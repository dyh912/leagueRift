import { useCallback, useEffect, useRef, useState } from "react";
import type { LeagueSnapshot } from "@leaguerift/game-bridge";
import { getRankHistorySnapshot } from "../../bridge";
import {
  readRankHistoryCache,
  writeRankHistoryCache,
} from "./rankHistoryCache";
import { RankHistoryService } from "./rankHistoryService";
import { buildTimelineRows } from "./rankSeasons";
import {
  EMPTY_RANK_QUEUE_STATE,
  type RankQueueHistoryState,
  type RankQueueType,
} from "./rankHistory.types";

const historyService = new RankHistoryService();

export function useRankHistory(
  open: boolean,
  account: LeagueSnapshot["account"],
  homeRanked: LeagueSnapshot["ranked"],
) {
  const [activeQueue, setActiveQueue] = useState<RankQueueType>("RANKED_SOLO_5x5");
  const [states, setStates] = useState<Partial<Record<RankQueueType, RankQueueHistoryState>>>({});
  const platformId = account.sgpServerId ?? account.region;
  const puuid = account.puuid;
  const identity = `${platformId}:${puuid}`;
  const currentIdentity = useRef(identity);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (currentIdentity.current !== identity) {
      currentIdentity.current = identity;
      requested.current.clear();
      setStates({});
    }
  }, [identity]);

  const loadQueue = useCallback(async (queueType: RankQueueType, retry = false) => {
    const requestKey = `${identity}:${queueType}`;
    if (!open || !puuid || (requested.current.has(requestKey) && !retry)) return;
    requested.current.add(requestKey);

    const cached = readRankHistoryCache(platformId, puuid, queueType);
    if (cached?.records.length) {
      setStates((current) => ({
        ...current,
        [queueType]: {
          status: "loaded",
          records: cached.records,
          timelineRows: buildTimelineRows(queueType, cached.records),
          lastUpdatedAt: cached.savedAt,
        },
      }));
    } else {
      setStates((current) => ({
        ...current,
        [queueType]: {
          ...EMPTY_RANK_QUEUE_STATE,
          status: "loading",
          timelineRows: buildTimelineRows(queueType, []),
        },
      }));
    }

    try {
      const snapshot = await getRankHistorySnapshot();
      if (currentIdentity.current !== identity) return;
      if (snapshot.puuid !== puuid || snapshot.platformId.toUpperCase() !== platformId.toUpperCase()) {
        throw new Error("RANK_HISTORY_IDENTITY_MISMATCH");
      }
      const records = await historyService.loadQueue(
        queueType,
        homeRanked,
        snapshot,
        cached?.records ?? [],
      );
      const updatedAt = Date.now();
      writeRankHistoryCache(platformId, puuid, queueType, records, updatedAt);
      setStates((current) => ({
        ...current,
        [queueType]: {
          status: "loaded",
          records,
          timelineRows: buildTimelineRows(queueType, records),
          lastUpdatedAt: updatedAt,
          error: snapshot.historyError ?? undefined,
        },
      }));
    } catch (error) {
      if (currentIdentity.current !== identity) return;
      const records = cached?.records ?? [];
      setStates((current) => ({
        ...current,
        [queueType]: {
          status: "error",
          records,
          timelineRows: buildTimelineRows(queueType, records),
          lastUpdatedAt: cached?.savedAt,
          error: error instanceof Error ? error.message : "历届段位暂时无法刷新",
        },
      }));
    }
  }, [homeRanked, identity, open, platformId, puuid]);

  useEffect(() => {
    if (open) void loadQueue(activeQueue);
  }, [activeQueue, loadQueue, open]);

  const retry = useCallback((queueType: RankQueueType) => {
    requested.current.delete(`${identity}:${queueType}`);
    void loadQueue(queueType, true);
  }, [identity, loadQueue]);

  return {
    activeQueue,
    setActiveQueue,
    state: states[activeQueue] ?? EMPTY_RANK_QUEUE_STATE,
    states,
    retry,
  };
}
