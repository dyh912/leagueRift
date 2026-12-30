import type { CurrentGameChampionUsage, CurrentGamePlayerStats, CurrentGameRecentMatch } from "@leaguerift/game-bridge";
import type { OngoingAnalysisSettings } from "./ongoingSettings";

type CachedSummary = {
  version: 4;
  puuid: string;
  matchCount: number;
  stats: CurrentGamePlayerStats;
  updatedAt: number;
};

const summaryCachePrefix = "leaguerift:ongoing-summary:v4";
function summaryCacheKey(puuid: string, matchCount: number, platform = "local"): string {
  // 即使实时桥接请求省略显式大区以保留原生 LCU/SGP 回退行为，
  // 缓存作用域仍以解析后的大区标识为准。
  return `${summaryCachePrefix}:${platform}:${encodeURIComponent(puuid)}:${matchCount}`;
}

export function loadSummaryCache(
  puuid: string,
  matchCount: number,
  ttlMinutes: OngoingAnalysisSettings["cacheTtlMinutes"],
  platform?: string,
): CurrentGamePlayerStats | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(summaryCacheKey(puuid, matchCount, platform));
    if (!raw) return undefined;
    const cache = JSON.parse(raw) as CachedSummary;
    if (
      cache.version !== 4
      || cache.puuid !== puuid
      || cache.matchCount !== matchCount
      || Date.now() - cache.updatedAt > ttlMinutes * 60_000
    ) {
      window.localStorage.removeItem(summaryCacheKey(puuid, matchCount, platform));
      return undefined;
    }
    return cache.stats;
  } catch {
    return undefined;
  }
}

export function saveSummaryCache(puuid: string, matchCount: number, stats: CurrentGamePlayerStats, platform?: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(summaryCacheKey(puuid, matchCount, platform), JSON.stringify({
      version: 4,
      puuid,
      matchCount,
      stats,
      updatedAt: Date.now(),
    } satisfies CachedSummary));
  } catch {
    // 仅尽力写入；存储空间已满时页面仍须保持渐进可用。
  }
}

export function filterStatsByQueue(
  stats: CurrentGamePlayerStats,
  queueId: number | undefined,
  queueScope: OngoingAnalysisSettings["queueScope"],
): CurrentGamePlayerStats | undefined {
  if (queueScope !== "current" || queueId === undefined) return stats;
  const recent = stats.recent.filter((match) => match.queueId === queueId);
  if (!recent.length) return undefined;

  const games = recent.length;
  const wins = recent.filter((match) => match.win).length;
  const losses = games - wins;
  const sum = (selector: (match: CurrentGameRecentMatch) => number) =>
    recent.reduce((total, match) => total + selector(match), 0);
  const average = (selector: (match: CurrentGameRecentMatch) => number) => sum(selector) / games;

  const champions = new Map<number, CurrentGameChampionUsage>();
  for (const match of recent) {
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
    winRate: wins / games,
    averageKda: deaths === 0 ? kills + assists : (kills + assists) / deaths,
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
