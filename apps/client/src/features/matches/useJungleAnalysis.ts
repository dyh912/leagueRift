import { useCallback, useEffect, useRef, useState } from "react";
import type { CurrentGameSnapshot, FriendRankingEntry, LeagueSnapshot, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { getFriendMatchHistory } from "../../bridge";
import { ongoingRecentMatchesForPuuid } from "../../app/appRuntime";
import { clampOngoingDetailCount } from "../ongoing/ongoingSettings";
import { loadJungleAnalysis } from "./loadJungleAnalysis";
import { analyzeJunglePathingProfile } from "./jungleAnalysisService";
import { jungleStateTtl } from "./jungleAnalysisRuntime";
import { getAppSettings } from "../settings/settings.store";
import { JUNGLE_MAX_DETAIL_COUNT, JUNGLE_LIVE_MAX_SUMMARY_SCAN, JUNGLE_PROFILE_MAX_SUMMARY_SCAN } from "./jungleSampling";
import { currentJungler } from "../ongoing/currentJungler";
import { loadJungleMatchDetails } from "./loadJungleMatchDetails";
import { OngoingJungleAnalysisQueue } from "../ongoing/OngoingJungleAnalysisQueue";
import { emptyJungleDiagnostics, isJungleSummary, jungleAnalysisCacheKey, latestJungleSummaries, loadJungleAnalysisCache, normalizePuuidKey, saveJungleAnalysisCache, jungleAnalysisCacheTtlMs, type JungleAnalysisByPuuid, type JungleAnalysisState, type JungleRequest } from "./jungleAnalysisRuntime";

type Options = {
  desktop: boolean;
  enabled: boolean;
  page: string;
  league?: LeagueSnapshot;
  historyOwner: string;
  history: RecentMatch[];
  historyLoading: boolean;
  selectedFriend?: FriendRankingEntry;
  friendMatches: RecentMatch[];
  friendMatchesLoading: boolean;
  ongoingSnapshot?: CurrentGameSnapshot;
  mockDetails?: MatchDetail[];
};

function liveIdentity(value: Options) {
  return JSON.stringify([value.enabled, value.page, value.league?.account.puuid, value.league?.account.sgpServerId,
    value.ongoingSnapshot?.platformId, value.ongoingSnapshot?.localPuuid,
    value.ongoingSnapshot?.gameId ?? value.ongoingSnapshot?.phase,
    value.ongoingSnapshot ? ["champ-select", "game-start", "in-game"].includes(value.ongoingSnapshot.phase) : false]);
}

export function useJungleAnalysis(options: Options) {
  const [jungleAnalysisByPuuid, setJungleAnalysisByPuuid] = useState<JungleAnalysisByPuuid>({});
  const stateRef = useRef(jungleAnalysisByPuuid);
  stateRef.current = jungleAnalysisByPuuid;
  const context = useRef(options);
  context.current = options;
  const liveEpoch = useRef({ identity: liveIdentity(options), generation: 0 });
  const identity = liveIdentity(options);
  if (liveEpoch.current.identity !== identity) liveEpoch.current = { identity, generation: liveEpoch.current.generation + 1 };
  const jungleAnalysisRequestIds = useRef(new Map<string, number>());
  const sequence = useRef(0);
  const active = useRef(new Map<string, number>());
  const pendingRefresh = useRef(new Map<string, JungleRequest>());
  const queue = useRef(new OngoingJungleAnalysisQueue(1));
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; jungleAnalysisRequestIds.current.clear(); pendingRefresh.current.clear(); queue.current.clear(); }; }, []);

  const requestJungleAnalysisByPuuid = useCallback((request?: string | JungleRequest) => {
    const ctx = context.current;
    const key = normalizePuuidKey(typeof request === "string" ? request : request?.puuid);
    if (!key || !ctx.enabled) return;
    const own = key === normalizePuuidKey(ctx.league?.account.puuid ?? ctx.historyOwner);
    const friend = key === normalizePuuidKey(ctx.selectedFriend?.id);
    const live = ctx.ongoingSnapshot?.teams.flatMap((team) => team.players).find((player) => normalizePuuidKey(player.puuid) === key);
    const scope = (typeof request === "object" ? request.scope : undefined) ?? (live ? "live" : "profile");
    const currentLiveContext = () => JSON.stringify(liveEpoch.current);
    const liveContext = scope === "live" ? currentLiveContext() : undefined;
    const platformId = (typeof request === "object" ? request.platformId ?? request.region : undefined)
      ?? (friend ? ctx.selectedFriend?.platformId ?? ctx.selectedFriend?.region : undefined)
      ?? ctx.league?.account.sgpServerId;
    const preferences = getAppSettings();
    const detailLimit = scope === "live" ? clampOngoingDetailCount(preferences.ongoing.detailCount) : JUNGLE_MAX_DETAIL_COUNT;
    const cacheKey = jungleAnalysisCacheKey(key, platformId) + (detailLimit < JUNGLE_MAX_DETAIL_COUNT ? ":limit=" + detailLimit : "");
    const sourceMatches = latestJungleSummaries(own ? ctx.history : friend ? ctx.friendMatches : ongoingRecentMatchesForPuuid(ctx.ongoingSnapshot, key),
      scope === "live" ? JUNGLE_LIVE_MAX_SUMMARY_SCAN : JUNGLE_PROFILE_MAX_SUMMARY_SCAN);
    const workKey = `${platformId ?? "unknown"}:${key}`;
    const publish = (state: JungleAnalysisState) => {
      if (!mounted.current) return;
      stateRef.current = { ...stateRef.current, [key]: state };
      setJungleAnalysisByPuuid(stateRef.current);
    };
    const existing = stateRef.current[key];
    const sameLiveContext = (value: JungleAnalysisState) => value.scope !== "live" || value.liveContext === currentLiveContext();
    const hasNewSamples = (value: JungleAnalysisState) => sourceMatches.some((match) => !value.matches.some((prior) => prior.gameId === match.gameId
      && (!match.historySource || prior.historySource === match.historySource)));
    if (existing?.analysisKey === cacheKey) {
      if (existing.loading && sameLiveContext(existing) && active.current.has(workKey)) {
        if (scope === "profile" && existing.scope === "live") pendingRefresh.current.set(cacheKey, { puuid: key, platformId, scope: "profile" });
        if (scope === "live" && hasNewSamples(existing) && pendingRefresh.current.get(cacheKey)?.scope !== "profile") {
          pendingRefresh.current.set(cacheKey, { puuid: key, platformId, scope: "live" });
        }
        if (import.meta.env.DEV) console.info("[jungle-analysis] inFlight=true networkRequest=0");
        return;
      }
      const fresh = Date.now() - (existing.updatedAt ?? 0) < jungleStateTtl(existing);
      if (fresh && sameLiveContext(existing) && !hasNewSamples(existing) && existing.loaded && (existing.status === "ready" || (existing.status === "empty" && !sourceMatches.some(isJungleSummary)))
        && (scope === "live" || existing.scope === "profile")) { if (import.meta.env.DEV) console.info("[jungle-analysis] memoryHit=true networkRequest=0"); return; }
      if (existing.status === "error" && sameLiveContext(existing) && !hasNewSamples(existing) && !(typeof request === "object" && request.retry)) return;
    }
    if (active.current.has(workKey) && jungleAnalysisRequestIds.current.get(key) === active.current.get(workKey)
      && (existing?.scope !== "live" || sameLiveContext(existing))) return;
    const cached = loadJungleAnalysisCache(cacheKey);
    if (cached && sameLiveContext(cached) && !hasNewSamples(cached) && !(cached.status === "empty" && sourceMatches.some(isJungleSummary)) && (scope === "live" || cached.scope === "profile")) { publish(cached); if (import.meta.env.DEV) console.info("[jungle-analysis] cacheHit=true networkRequest=0"); return; }
    const reusableDetails = cached?.details ?? (existing?.analysisKey === cacheKey && Date.now() - (existing.updatedAt ?? 0) < jungleAnalysisCacheTtlMs ? existing.details : []);
    const requestId = ++sequence.current;
    if (existing?.scope === "live" && !sameLiveContext(existing)) pendingRefresh.current.delete(cacheKey);
    jungleAnalysisRequestIds.current.set(key, requestId);
    active.current.set(workKey, requestId);
    const startedAt = performance.now();
    const isCurrent = () => mounted.current && context.current.enabled && jungleAnalysisRequestIds.current.get(key) === requestId
      && (scope !== "live" || currentLiveContext() === liveContext);
    let state: JungleAnalysisState = { matches: sourceMatches, details: [], loading: true, loaded: false, status: "loading", diagnostics: { ...emptyJungleDiagnostics(), detailLimit, summariesLoaded: sourceMatches.length, jungleSummaryCount: sourceMatches.filter(isJungleSummary).length }, analysisKey: cacheKey, scope, liveContext };
    publish(state);
    const finish = (next: JungleAnalysisState) => {
      if (active.current.get(workKey) === requestId) active.current.delete(workKey);
      if (!isCurrent()) return;
      state = { ...next, updatedAt: Date.now() };
      publish(state);
      saveJungleAnalysisCache(cacheKey, state);
      const upgrade = pendingRefresh.current.get(cacheKey);
      pendingRefresh.current.delete(cacheKey);
      if (upgrade) requestJungleAnalysisByPuuid(upgrade);
      if (import.meta.env.DEV) {
        const d = state.diagnostics;
        console.info(`[jungle-analysis] scope=${scope} summary=${d.summariesLoaded} jungle=${d.jungleSummaryCount} detailRequested=${d.detailsRequested} detailSuccess=${d.detailsLoaded} timelineSuccess=${d.timelinesLoaded} timelineFailed=${d.timelinesFailed} cost=${Math.round(performance.now() - startedAt)}ms`);
      }
    };
    queue.current.enqueue({ key: `${cacheKey}:${requestId}`, run: () => loadJungleAnalysis({
      sourceMatches, puuid: key, scope, isCurrent, detailLimit, concurrency: preferences.network.detailConcurrency,
      loadSummaries: async (offset, count) => !ctx.desktop || ctx.mockDetails ? [] : (await getFriendMatchHistory(key, offset, count, platformId, undefined, "background")).matches,
      loadDetails: async (ids, summaries) => {
        if (ctx.mockDetails) return ctx.mockDetails.filter((detail) => ids.includes(detail.gameId));
        const reused = reusableDetails.filter((detail) => ids.includes(detail.gameId) && (!summaries.find((match) => match.gameId === detail.gameId)?.historySource
          || summaries.find((match) => match.gameId === detail.gameId)?.historySource === detail.gameSource));
        const missing = ids.filter((id) => !reused.some((detail) => detail.gameId === id));
        const batches = await Promise.all(missing.map((gameId) => loadJungleMatchDetails([gameId], { puuid: key, platformId,
          expectedSource: summaries.find((match) => match.gameId === gameId)?.historySource })));
        const batch = batches.reduce((sum, item) => ({ details: [...sum.details, ...item.details], detailsLoaded: sum.detailsLoaded + item.detailsLoaded,
          timelinesLoaded: sum.timelinesLoaded + item.timelinesLoaded, timelinesFailed: sum.timelinesFailed + item.timelinesFailed,
          detailRequests: (sum.detailRequests ?? 0) + (item.detailRequests ?? 0), timelineRequests: (sum.timelineRequests ?? 0) + (item.timelineRequests ?? 0) }),
          { details: [] as MatchDetail[], detailsLoaded: 0, timelinesLoaded: 0, timelinesFailed: 0, detailRequests: 0, timelineRequests: 0 });
        return { ...batch, details: [...reused, ...batch.details], detailsLoaded: reused.length + batch.detailsLoaded,
          timelinesLoaded: reused.length + batch.timelinesLoaded };
      },
      onProgress: (diagnostics) => {
        if (!isCurrent()) return;
        state = { ...state, diagnostics };
        publish(state);
      },
      onPartial: (matches, details) => {
        if (!isCurrent()) return;
        state = { ...state, matches, details, profile: analyzeJunglePathingProfile({ matches, details, puuid: key }) };
        publish(state);
      },
    }), onSuccess: (result) => {
      if (import.meta.env.DEV) console.info(`[jungle-analysis] summaryRequest=${result.summaryRequests} detailRequest=${result.detailRequests} timelineRequest=${result.timelineRequests}`);
      const error = result.diagnostics.jungleSummaryCount > 0 && result.diagnostics.timelinesLoaded === 0
        ? `找到 ${result.diagnostics.jungleSummaryCount} 场打野记录，但${result.diagnostics.timelinesFailed ? "时间线读取失败" : "没有可用的打野时间线"}` : undefined;
      finish({ ...state, matches: result.summaries, details: result.details, profile: result.profile, diagnostics: result.diagnostics, loading: false, loaded: true, status: error ? "error" : result.details.length ? "ready" : "empty", error });
    }, onError: () => finish({ ...state, loading: false, loaded: true, status: "error", error: "打野历史读取失败，请点击重试" }) });
  }, []);

  useEffect(() => {
    if (!options.enabled || options.page !== "ongoing" || !options.ongoingSnapshot) return;
    // 账号/平台解析完成或离开后返回时，绝不能残留过期的加载中状态。
    for (const team of options.ongoingSnapshot.teams) {
      const player = currentJungler(options.ongoingSnapshot, team);
      if (!player) continue;
      const state = stateRef.current[normalizePuuidKey(player.puuid)];
      if (state?.scope === "live" && state.loading && state.liveContext !== JSON.stringify(liveEpoch.current)) {
        requestJungleAnalysisByPuuid({ puuid: player.puuid, platformId: player.platformId ?? options.ongoingSnapshot.platformId, scope: "live" });
      }
    }
  }, [identity, options.enabled, options.page, options.ongoingSnapshot, requestJungleAnalysisByPuuid]);

  useEffect(() => {
    if (!options.enabled || options.page !== "matches") return;
    const targets = [
      { puuid: options.league?.account.puuid ?? options.historyOwner, platformId: options.league?.account.sgpServerId, matches: options.history, loading: options.historyLoading },
      { puuid: options.selectedFriend?.id, platformId: options.selectedFriend?.platformId ?? options.selectedFriend?.region, matches: options.friendMatches, loading: options.friendMatchesLoading },
    ].filter((target) => target.puuid && !target.loading && target.matches.length > 0);
    const timer = window.setTimeout(() => {
      for (const target of targets) {
        requestJungleAnalysisByPuuid({ puuid: target.puuid, platformId: target.platformId, scope: "profile" });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [options.enabled, options.page, options.league?.account.puuid, options.league?.account.sgpServerId, options.historyOwner, options.history, options.historyLoading, options.selectedFriend, options.friendMatches, options.friendMatchesLoading, requestJungleAnalysisByPuuid]);
  return { ensureJungleAnalysis: requestJungleAnalysisByPuuid, jungleAnalysisByPuuid, setJungleAnalysisByPuuid, jungleAnalysisRequestIds, requestJungleAnalysisByPuuid };
}
