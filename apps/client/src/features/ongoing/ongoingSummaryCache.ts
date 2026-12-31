import type { CurrentGameChampionUsage, CurrentGamePlayerStats, CurrentGameRecentMatch } from "@leaguerift/game-bridge";
import type { OngoingAnalysisSettings } from "./ongoingSettings";

type CachedSummary = {
  version: 6;
  puuid: string;
  matchCount: number;
  stats: CurrentGamePlayerStats;
  updatedAt: number;
};

const summaryCachePrefix = "leaguerift:ongoing-summary:v6";
const maxSummaryWindows = 40;
function summaryCacheKey(puuid: string, platform = "local", queueTag = "all"): string {
  // 即使实时桥接请求省略显式大区以保留原生 LCU/SGP 回退行为，
  // 缓存作用域仍以解析后的大区标识与队列标签为准。
  return `${summaryCachePrefix}:${platform}:${queueTag}:${encodeURIComponent(puuid)}`;
}

export function loadSummaryWindow(
  puuid: string,
  limit: number,
  ttlMinutes: OngoingAnalysisSettings["cacheTtlMinutes"],
  platform?: string,
  queueTag?: string,
): { stats: CurrentGamePlayerStats; requestedCount: number } | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const key = summaryCacheKey(puuid, platform, queueTag);
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const cache = JSON.parse(raw) as CachedSummary;
    if (
      cache.version !== 6
      || cache.puuid !== puuid
      || !Number.isSafeInteger(cache.matchCount)
      || cache.matchCount < 1
      || cache.matchCount > 200
      || !Array.isArray(cache.stats?.recent)
      || !cache.stats.recent.length
      || !Number.isFinite(cache.updatedAt)
      || Date.now() - cache.updatedAt > ttlMinutes * 60_000
    ) {
      window.localStorage.removeItem(key);
      return undefined;
    }
    return { stats: limit < cache.stats.recent.length
      ? aggregateOngoingStats(cache.stats.recent.slice(0, limit)) : cache.stats, requestedCount: cache.matchCount };
  } catch {
    return undefined;
  }
}

export function saveSummaryCache(
  puuid: string,
  matchCount: number,
  stats: CurrentGamePlayerStats,
  platform?: string,
  queueTag?: string,
): void {
  if (typeof window === "undefined" || !stats.recent.length) return;
  const queueId = queueTag?.startsWith("q_") ? Number(queueTag.slice(2)) : undefined;
  if (queueId !== undefined && stats.recent.some((match) => match.queueId !== queueId)) return;
  try {
    const storage = window.localStorage;
    const key = summaryCacheKey(puuid, platform, queueTag);
    const previous = loadSummaryWindow(puuid, 200, 10, platform, queueTag);
    // 小样本与已缓存完整战绩起始相同时，保留原有覆盖范围和时间戳。
    if (previous && previous.requestedCount > matchCount && previous.stats.recent.length >= stats.recent.length
      && stats.recent.every((match, index) => previous.stats.recent[index]?.gameId === match.gameId
        && previous.stats.recent[index].historySource === match.historySource)) return;
    const encoded = JSON.stringify({
      version: 6,
      puuid,
      matchCount,
      stats,
      updatedAt: Date.now(),
    } satisfies CachedSummary);
    pruneSummaryWindows(storage, key);
    try { storage.setItem(key, encoded); }
    catch { pruneSummaryWindows(storage, key, true); storage.setItem(key, encoded); }
  } catch {
    // 仅尽力写入；存储空间已满时页面仍须保持渐进可用。
  }
}

function pruneSummaryWindows(storage: Storage, key: string, reclaim = false): void {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    .filter((value): value is string => value !== null);
  // v5 每个数量保存一份重复战绩，迁移时仅清理本业务的旧缓存。
  for (const legacy of keys.filter((value) => value.startsWith("leaguerift:ongoing-summary:v5:"))) {
    storage.removeItem(legacy);
  }
  const windows = keys.filter((value) => value !== key && value.startsWith(summaryCachePrefix + ":"));
  const count = Math.max(reclaim ? Math.ceil(windows.length / 3) : 0, windows.length - maxSummaryWindows + 1);
  if (count <= 0) return;
  const age = (name: string) => {
    try { return Number(JSON.parse(storage.getItem(name) ?? "{}").updatedAt) || 0; }
    catch { return 0; }
  };
  windows.map((name) => ({ name, updated: age(name) })).sort((a, b) => a.updated - b.updated)
    .slice(0, count).forEach(({ name }) => storage.removeItem(name));
}

export function isOngoingAnalysisSample(match: Pick<CurrentGameRecentMatch, "winResult" | "gameType" | "gameMode" | "queueCategory">): boolean {
  return !match.winResult
    && (!match.gameType || match.gameType === "MATCHED_GAME")
    && match.gameMode !== "PRACTICETOOL"
    && !["bot", "practice", "custom"].includes(match.queueCategory ?? "");
}

export function filterStatsByQueue(
  stats: CurrentGamePlayerStats,
  queueId: number | undefined,
  queueScope: OngoingAnalysisSettings["queueScope"],
): CurrentGamePlayerStats | undefined {
  const recent = queueScope === "current" && queueId !== undefined
    ? stats.recent.filter((match) => match.queueId === queueId)
    : stats.recent;
  if (!recent.length) return recent === stats.recent ? stats : undefined;
  const eligible = recent.filter(isOngoingAnalysisSample);
  if (recent === stats.recent && eligible.length === recent.length) return stats;

  return aggregateOngoingStats(recent, eligible);
}

function aggregateOngoingStats(recent: CurrentGameRecentMatch[], eligible = recent.filter(isOngoingAnalysisSample)): CurrentGamePlayerStats {
  const games = eligible.length;
  const wins = eligible.filter((match) => match.win).length;
  const losses = games - wins;
  const sum = (selector: (match: CurrentGameRecentMatch) => number) =>
    eligible.reduce((total, match) => total + selector(match), 0);
  const average = (selector: (match: CurrentGameRecentMatch) => number) => sum(selector) / Math.max(games, 1);

  const champions = new Map<number, CurrentGameChampionUsage>();
  for (const match of eligible) {
    const usage = champions.get(match.championId) ?? { championId: match.championId, games: 0, wins: 0 };
    usage.games += 1;
    usage.wins += match.win ? 1 : 0;
    champions.set(match.championId, usage);
  }

  const kills = average((match) => match.kills);
  const deaths = average((match) => match.deaths);
  const assists = average((match) => match.assists);

  return {
    games,
    wins,
    losses,
    winRate: wins / Math.max(games, 1),
    averageKda: (sum((match) => match.kills) + sum((match) => match.assists)) / Math.max(sum((match) => match.deaths), 1),
    averageKills: kills,
    averageDeaths: deaths,
    averageAssists: assists,
    averageDamage: average((match) => match.damageToChampions),
    averageGold: average((match) => match.goldEarned ?? 0),
    averageCs: average((match) => match.creepScore ?? 0),
    champions: [...champions.values()].sort((a, b) => b.games - a.games),
    recent,
  };
}
