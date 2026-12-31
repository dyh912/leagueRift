import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { cacheTtl } from "../../cache-policy";
import { JUNGLE_MAX_DETAIL_COUNT, JUNGLE_HISTORY_SUMMARY_COUNT, JUNGLE_PROFILE_MAX_SUMMARY_SCAN, JUNGLE_LIVE_MAX_SUMMARY_SCAN } from "./jungleSampling";

import type { JungleAnalysisScope } from "./jungleSampling";
import type { JunglePathingProfile } from "./jungleAnalysisService";

export type JungleRequest = { puuid?: string; championId?: number; platformId?: string; region?: string; scope?: JungleAnalysisScope; retry?: boolean };
export interface JungleAnalysisDiagnostics {
  detailLimit?: number;
  summariesLoaded: number;
  jungleSummaryCount: number;
  detailsRequested: number;
  detailsLoaded: number;
  timelinesLoaded: number;
  timelinesFailed: number;
}
export const emptyJungleDiagnostics = (): JungleAnalysisDiagnostics => ({ summariesLoaded: 0, jungleSummaryCount: 0, detailsRequested: 0, detailsLoaded: 0, timelinesLoaded: 0, timelinesFailed: 0 });
export interface JungleAnalysisState {
  matches: RecentMatch[];
  details: MatchDetail[];
  status: "idle" | "loading" | "ready" | "empty" | "error";
  diagnostics: JungleAnalysisDiagnostics;
  loading: boolean;
  loaded: boolean;
  scope?: JungleAnalysisScope;
  updatedAt?: number;
  profile?: JunglePathingProfile;
  /** 玩家样本身份标识，独立于当前英雄展示上下文。 */
  analysisKey?: string;
  championId?: number;
  error?: string;
  liveContext?: string;
}

export type JungleAnalysisByPuuid = Record<string, JungleAnalysisState>;

/** 兼容导出项；首轮详情调度使用其独立的并发上限。 */
export const jungleTimelineSampleLimit = JUNGLE_MAX_DETAIL_COUNT;
export const jungleAnalysisCacheTtlMs = cacheTtl("jungleAnalysis");
export const jungleEmptyCacheTtlMs = 30_000;
export const jungleStateTtl = (state: JungleAnalysisState) => state.status === "empty" ? jungleEmptyCacheTtlMs : jungleAnalysisCacheTtlMs;

const jungleAnalysisCachePrefix = "leaguerift:jungle-analysis:v6";

type CachedJungleAnalysisState = {
  version: 6;
  key: string;
  state: JungleAnalysisState;
  updatedAt: number;
};

export function normalizePuuidKey(puuid?: string): string {
  return (puuid ?? "").trim().toLowerCase();
}

export function jungleDetailIdsFromMatches(
  matches: RecentMatch[],
  limit = jungleTimelineSampleLimit,
  scope: JungleAnalysisScope = "live",
): string[] {
  const sampleLimit = Math.max(0, Math.min(JUNGLE_MAX_DETAIL_COUNT, Math.floor(limit)));
  if (!sampleLimit) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const match of latestJungleSummaries(matches, scope === "profile" ? JUNGLE_PROFILE_MAX_SUMMARY_SCAN : JUNGLE_LIVE_MAX_SUMMARY_SCAN)) {
    if (!isJungleSummary(match) || seen.has(match.gameId)) continue;
    seen.add(match.gameId);
    ids.push(match.gameId);
    if (ids.length >= sampleLimit) break;
  }
  return ids;
}

export function jungleAnalysisCacheKey(puuid: string, platformId = "unknown"): string {
  return `${jungleAnalysisCachePrefix}:${encodeURIComponent(platformId.toUpperCase())}:${encodeURIComponent(normalizePuuidKey(puuid))}`;
}

export function loadJungleAnalysisCache(key: string): JungleAnalysisState | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    for (const oldKey of Object.keys(window.localStorage)) {
      if (/^leaguerift:jungle-analysis:v[45]:/.test(oldKey)) window.localStorage.removeItem(oldKey);
    }
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const cache = JSON.parse(raw) as CachedJungleAnalysisState;
    if (cache.version !== 6 || cache.key !== key || Date.now() - cache.updatedAt > jungleStateTtl(cache.state)) {
      window.localStorage.removeItem(key);
      return undefined;
    }
    return {
      ...cache.state,
      loading: false,
      loaded: true,
      analysisKey: key,
      updatedAt: cache.updatedAt,
    };
  } catch {
    return undefined;
  }
}

export function saveJungleAnalysisCache(key: string, state: JungleAnalysisState): void {
  if (typeof window === "undefined" || state.loading || !state.loaded || state.status === "error") return;
  try {
    window.localStorage.setItem(key, JSON.stringify({
      version: 6,
      key,
      state: {
        ...state,
        loading: false,
        loaded: true,
      },
      updatedAt: Date.now(),
    } satisfies CachedJungleAnalysisState));
  } catch {
    // 缓存写入尽力而为，分析结果仍可直接基于实时数据渲染。
  }
}

export function clearJungleAnalysisCache(): void {
  if (typeof window === "undefined") return;
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) =>
      window.localStorage.key(index),
    ).filter((key): key is string => Boolean(key?.startsWith("leaguerift:jungle-analysis:")));
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // 尽力清理；断连清理时也会同步丢弃内存中的分析状态。
  }
}

function isExcludedJungleMode(gameMode?: string, gameType?: string): boolean {
  const mode = (gameMode ?? "").toUpperCase();
  const type = (gameType ?? "").toUpperCase();
  return Boolean(mode && mode !== "CLASSIC")
    || Boolean(type && type !== "MATCHED_GAME");
}

export function latestJungleSummaries(matches: RecentMatch[], limit = JUNGLE_HISTORY_SUMMARY_COUNT): RecentMatch[] {
  return [...new Map([...matches].sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0)).map((match) => [match.gameId, match])).values()].slice(0, limit);
}

export function isJungleSummary(match: RecentMatch): boolean {
  return !match.winResult && Number(match.mapId) === 11 && !isExcludedJungleMode(match.gameMode, match.gameType)
    && ((match.teamPosition ?? "").toUpperCase() === "JUNGLE" || (match.spellIds ?? []).includes(11));
}
