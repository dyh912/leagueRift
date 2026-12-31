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
  const [revision, refresh] = useState(0);
  const request = useRef(0);
  const selfPuuid = league?.account.puuid;
  const targetPuuid = selectedFriend?.id;
  const region = league?.account.region;
  const platformId = league?.account.sgpServerId ?? region;
  const pair = !ongoingMockMode && selfPuuid && targetPuuid && selfPuuid !== targetPuuid
    ? `${platformId}:${selfPuuid}:${targetPuuid}` : "";
  const [selection, setSelection] = useState({ pair, page: 1 });
  const page = selection.pair === pair ? selection.page : 1;
  const persisted = useRef(new Set<string>());

  useEffect(() => {
    if (ongoingMockMode || !desktop || !selfPuuid) return;
    let active = true;
    void backfillEncounters().then(result => {
      if (active && result.insertedCount) refresh(value => value + 1);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [desktop, ongoingMockMode, selfPuuid, platformId]);

  const discovered = useMemo(() => {
    if (!pair || !selfPuuid || !targetPuuid || ongoingMockMode) return [];
    return resolveEncounteredGames({
      selfPuuid, targetPuuid, savedGames: [], histories: [...history, ...friendMatches],
      region, platformId,
    }).games;
  }, [pair, selfPuuid, targetPuuid, ongoingMockMode, history, friendMatches, region, platformId]);

  useEffect(() => {
    setSelection(previous => previous.pair === pair ? previous : { pair, page: 1 });
    setEncounterPage(undefined);
    setEncounterError("");
    setEncounterLoading(false);
    persisted.current = new Set();
  }, [pair]);

  useEffect(() => {
    if (!pair || !selfPuuid || !targetPuuid || ongoingMockMode) return;
    const id = ++request.current;
    const pageSize = 10;
    async function load(owner: string, target: string) {
      if (!desktop) {
        const offset = (page - 1) * pageSize;
        setEncounterPage({ page, pageSize, total: discovered.length,
          data: discovered.slice(offset, offset + pageSize).map(game => game.record) });
        return;
      }
      setEncounterLoading(true);
      setEncounterError("");
      try {
        // 先按本机唯一键补录再分页，避免跨页重复统计、混入其他玩家以及恢复已删除记录。
        const saved = persisted.current;
        const inputs = discovered.filter(game => !saved.has(game.record.gameId))
          .map(encounterPersistenceInput)
          .filter((input): input is NonNullable<typeof input> => Boolean(input));
        if (inputs.length) {
          await recordEncounteredGames(inputs);
          if (request.current !== id) return;
          for (const game of inputs) saved.add(game.gameId);
        }
        const next = await queryEncounteredGames(owner, target, page, pageSize);
        if (request.current !== id) return;
        const last = Math.max(1, Math.ceil(next.total / pageSize));
        if (page > last) {
          setSelection({ pair, page: last });
          return;
        }
        const relations = new Map(discovered.map(game => [game.record.gameId, game.record.relation]));
        setEncounterPage({ ...next, data: next.data.map(record => ({
          ...record, relation: record.relation ?? relations.get(record.gameId),
        })) });
      } catch (error) {
        if (request.current === id) setEncounterError(error instanceof Error ? error.message : String(error));
      } finally {
        if (request.current === id) setEncounterLoading(false);
      }
    }
    void load(selfPuuid, targetPuuid);
    return () => { request.current += 1; };
  }, [desktop, discovered, ongoingMockMode, page, pair, revision, selfPuuid, targetPuuid]);

  function loadEncounterPage(next: number) {
    if (next === page) refresh(value => value + 1);
    else setSelection({ pair, page: next });
  }

  function resetEncounter() {
    request.current += 1;
    setEncounterPage(undefined);
    setEncounterError("");
    setEncounterLoading(false);
  }

  return { encounterPage: selection.pair === pair ? encounterPage : undefined, encounterLoading, encounterError, loadEncounterPage, resetEncounter };
}
