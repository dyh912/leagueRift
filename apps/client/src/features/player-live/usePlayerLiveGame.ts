import { useCallback, useEffect, useRef, useState } from "react";
import type { RemoteLiveGameSnapshot } from "@leaguerift/game-bridge";
import { getRemoteLiveGame } from "../../bridge";
import { playerLiveGamePhase, type PlayerLiveGamePhase } from "./playerLiveGameVm";

const LIVE_REFRESH_INTERVAL_MS = 25_000;
const IDLE_REFRESH_INTERVAL_MS = 35_000;
const MIN_FORCE_REFRESH_INTERVAL_MS = 5_000;

export function isLikelyPuuid(value: string): boolean {
  return /^[A-Za-z0-9-]{16,128}$/.test(value.trim());
}

export function usePlayerLiveGame(puuid: string, platformId?: string) {
  const [snapshot, setSnapshot] = useState<RemoteLiveGameSnapshot>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const lastRequestAt = useRef(0);
  const snapshotRef = useRef<RemoteLiveGameSnapshot | undefined>(undefined);
  const requestRef = useRef<Promise<void> | undefined>(undefined);

  const load = useCallback(async (forceRefresh = false) => {
    if (!isLikelyPuuid(puuid)) {
      setLoading(false);
      setError("该玩家暂不支持实时对局查询");
      return Promise.resolve();
    }
    if (requestRef.current) return requestRef.current;
    const now = Date.now();
    if (forceRefresh && now - lastRequestAt.current < MIN_FORCE_REFRESH_INTERVAL_MS) return Promise.resolve();
    lastRequestAt.current = now;
    setLoading(true);
    setError(undefined);
    const request = getRemoteLiveGame(puuid, platformId, forceRefresh)
      .then((next) => {
        snapshotRef.current = next;
        setSnapshot(next);
      })
      .catch(() => {
        setError("实时对局服务暂时不可用");
      })
      .finally(() => {
        requestRef.current = undefined;
        setLoading(false);
      });
    requestRef.current = request;
    return request;
  }, [platformId, puuid]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleNext = () => {
      if (cancelled) return;
      const delay = snapshotRef.current?.state === "in-game"
        ? LIVE_REFRESH_INTERVAL_MS
        : IDLE_REFRESH_INTERVAL_MS;
      timer = setTimeout(async () => {
        await load(false);
        scheduleNext();
      }, delay);
    };
    void load(false).then(scheduleNext);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const phase: PlayerLiveGamePhase = playerLiveGamePhase(snapshot, loading);
  return {
    snapshot,
    phase,
    loading,
    error,
    refresh: () => load(true),
  };
}
