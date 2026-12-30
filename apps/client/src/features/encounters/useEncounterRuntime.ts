import { useEffect, useMemo, useRef, useState } from "react";
import type { EncounterPage, FriendRankingEntry, LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import { backfillEncounters, queryEncounteredGames, recordEncounteredGames } from "../../bridge";
import { encounterPersistenceInput, resolveEncounteredGames } from "./resolveEncounteredGames";

interface EncounterRuntimeOptions {
  league?: LeagueSnapshot;
  selectedFriend?: FriendRankingEntry;
  history: RecentMatch[];
  friendMatches: RecentMatch[];
  desktop: boolean;
  ongoingMockMode: boolean;
}

export function useEncounterRuntime({ league, selectedFriend, history, friendMatches, desktop, ongoingMockMode }: EncounterRuntimeOptions) {
  const [encounterPage, setEncounterPage] = useState<EncounterPage>();
  const [encounterLoading, setEncounterLoading] = useState(false);
  const [encounterError, setEncounterError] = useState("");
  const [encounterRevision, setEncounterRevision] = useState(0);
  const [encounterBaseRevision, setEncounterBaseRevision] = useState(0);
  const encounterRequestId = useRef(0);
  const encounterMergeRequestId = useRef(0);
  const encounterBasePageRef = useRef<EncounterPage | undefined>(undefined);
  const encounterBackfillKey = useRef("");

  useEffect(() => {
    const selfPuuid = league?.account.puuid;
    const targetPuuid = selectedFriend?.id;
    if (!selfPuuid || !targetPuuid || selfPuuid === targetPuuid) {
      encounterRequestId.current += 1;
      encounterMergeRequestId.current += 1;
      encounterBasePageRef.current = undefined;
      setEncounterPage(undefined);
      setEncounterError("");
      setEncounterLoading(false);
      return;
    }
    const requestId = encounterRequestId.current + 1;
    encounterRequestId.current = requestId;
    setEncounterLoading(true);
    setEncounterError("");
    void queryEncounteredGames(selfPuuid, targetPuuid, 1, 10)
      .then((page) => {
        if (encounterRequestId.current !== requestId) return;
        encounterBasePageRef.current = page;
        setEncounterBaseRevision((value) => value + 1);
        setEncounterPage(page);
      })
      .catch((error) => {
        if (encounterRequestId.current !== requestId) return;
        setEncounterError(error instanceof Error ? error.message : String(error));
        setEncounterPage(undefined);
      })
      .finally(() => {
        if (encounterRequestId.current === requestId) setEncounterLoading(false);
      });
    return () => { encounterRequestId.current += 1; };
  }, [encounterRevision, league?.account.puuid, selectedFriend?.id]);

  const encounterHistoryKey = useMemo(
    () => `${selectedFriend?.id ?? ""}:${history.map((match) => match.gameId).join(",")}:${friendMatches.map((match) => match.gameId).join(",")}`,
    [friendMatches, history, selectedFriend?.id],
  );

  useEffect(() => {
    const selfPuuid = league?.account.puuid;
    const targetPuuid = selectedFriend?.id;
    const basePage = encounterBasePageRef.current;
    if (!selfPuuid || !targetPuuid || selfPuuid === targetPuuid || !basePage) return;
    const requestId = encounterMergeRequestId.current + 1;
    encounterMergeRequestId.current = requestId;
    const resolved = resolveEncounteredGames({
      selfPuuid, targetPuuid, savedGames: basePage.data, histories: [...history, ...friendMatches],
      region: league?.account.region ?? "unknown",
      platformId: league?.account.sgpServerId ?? league?.account.region ?? "unknown",
    });
    const mergedPage: EncounterPage = {
      ...basePage,
      data: resolved.games.slice(0, basePage.pageSize).map((game) => game.record),
      total: basePage.total + resolved.newGames.length,
    };
    setEncounterPage((current) => current && encounterMergeRequestId.current === requestId ? mergedPage : current);
    const inputs = resolved.newGames.map(encounterPersistenceInput)
      .filter((input): input is NonNullable<ReturnType<typeof encounterPersistenceInput>> => Boolean(input));
    if (inputs.length) void recordEncounteredGames(inputs).catch(() => undefined);
  }, [encounterBaseRevision, encounterHistoryKey, friendMatches, history, league?.account.puuid, league?.account.region, league?.account.sgpServerId, selectedFriend?.id]);

  useEffect(() => {
    const selfPuuid = league?.account.puuid;
    if (ongoingMockMode || !desktop || !selfPuuid) return;
    const key = `${selfPuuid}:${league.account.sgpServerId ?? league.account.region ?? ""}`;
    if (encounterBackfillKey.current === key) return;
    encounterBackfillKey.current = key;
    void backfillEncounters().then(() => setEncounterRevision((revision) => revision + 1)).catch(() => undefined);
  }, [desktop, league?.account.puuid, league?.account.region, league?.account.sgpServerId]);

  async function loadEncounterPage(page: number) {
    const selfPuuid = league?.account.puuid;
    const targetPuuid = selectedFriend?.id;
    if (!selfPuuid || !targetPuuid || selfPuuid === targetPuuid) return;
    const requestId = encounterRequestId.current + 1;
    encounterRequestId.current = requestId;
    setEncounterLoading(true);
    setEncounterError("");
    try {
      const next = await queryEncounteredGames(selfPuuid, targetPuuid, page, 10);
      if (encounterRequestId.current === requestId) {
        encounterBasePageRef.current = next;
        setEncounterBaseRevision((value) => value + 1);
        setEncounterPage(next);
      }
    } catch (error) {
      if (encounterRequestId.current === requestId) setEncounterError(error instanceof Error ? error.message : String(error));
    } finally {
      if (encounterRequestId.current === requestId) setEncounterLoading(false);
    }
  }

  function resetEncounter() {
    encounterRequestId.current += 1;
    encounterMergeRequestId.current += 1;
    encounterBasePageRef.current = undefined;
    setEncounterPage(undefined);
  }

  return { encounterPage, encounterLoading, encounterError, loadEncounterPage, resetEncounter };
}
