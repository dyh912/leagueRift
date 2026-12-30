import { useCallback, useEffect, useReducer, useRef } from "react";
import type { MatchCoreDetail, MatchDetail } from "@leaguerift/game-bridge";
import { getMatchTimeline } from "../../../bridge";
import type { RequestPriority } from "../../../request-scheduler";
import { loadMatchTimelineCache, saveMatchTimelineCache } from "../../../match-cache";
import { createMatchDetailState, matchDetailStateReducer, toMatchCoreDetail } from "./matchDetailState";

export function useMatchTimeline(detail?: MatchCoreDetail | MatchDetail) {
  const [state, dispatch] = useReducer(matchDetailStateReducer, detail ? toMatchCoreDetail(detail) : undefined, createMatchDetailState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const identity = `${detail?.platformId ?? "unknown"}:${detail?.gameId ?? ""}`;
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const inFlight = useRef<{ identity: string; promise: Promise<void>; controller: AbortController } | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => () => {
    if (inFlight.current?.identity === identity) inFlight.current.controller.abort();
  }, [identity]);
  useEffect(() => {
    const previous = stateRef.current.core;
    if (detail && previous?.gameId === detail.gameId && previous.platformId === detail.platformId) dispatch({ type: "core/success", core: toMatchCoreDetail(detail) });
    else dispatch({ type: "reset", core: detail ? toMatchCoreDetail(detail) : undefined });
    if (detail && "timeline" in detail) dispatch({ type: "timeline/success", timeline: detail });
  }, [detail]);

  const ensureTimelineLoaded = useCallback((priority: RequestPriority = "interactive"): Promise<void> => {
    if (!detail) return Promise.resolve();
    if (inFlight.current?.identity === identity && !inFlight.current.controller.signal.aborted) return inFlight.current.promise;
    const current = stateRef.current;
    if (current.core?.gameId === detail.gameId && current.core.platformId === detail.platformId && current.timeline) return Promise.resolve();
    const cacheKey = { platformId: detail.platformId ?? "unknown", gameId: detail.gameId };
    const cached = loadMatchTimelineCache(cacheKey);
    if (cached) {
      dispatch({ type: "timeline/success", timeline: { gameId: detail.gameId, timelineSource: cached.timelineSource, timeline: cached.timeline } });
      return Promise.resolve();
    }
    dispatch({ type: "timeline/request" });
    const isCurrent = () => mounted.current && currentIdentity.current === identity;
    const request = { identity, promise: Promise.resolve(), controller: new AbortController() };
    const promise = (async () => {
      try {
        const timeline = await getMatchTimeline({ gameId: detail.gameId, platformId: detail.platformId }, priority, request.controller.signal);
        saveMatchTimelineCache({ platformId: cacheKey.platformId, timeline });
        if (isCurrent()) dispatch({ type: "timeline/success", timeline });
      } catch (error) {
        if (isCurrent() && !request.controller.signal.aborted) dispatch({ type: "timeline/failure", error: error instanceof Error ? error.message : String(error) });
      } finally {
        if (inFlight.current === request) inFlight.current = undefined;
        if (isCurrent()) dispatch({ type: "timeline/settled" });
      }
    })();
    request.promise = promise;
    inFlight.current = request;
    return promise;
  }, [detail, identity]);
  return { resourceState: state, ensureTimelineLoaded };
}
