import type {
  CurrentGameRecentMatch,
  CurrentGameSnapshot,
  GameClientState,
  LeagueSnapshot,
  MatchDetail,
  MatchDetailRequest,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { getFullMatchDetail } from "../bridge";
import type { RequestPriority } from "../request-scheduler";
import {
  loadMatchDetailCache,
  matchHistoryFreshMs,
  type CachedMatchHistory,
} from "../match-cache";
import { cacheAndReportMatchDetail } from "../features/matches/matchCacheReporting";
import { normalizePuuidKey } from "../features/matches/jungleAnalysisRuntime";
import { detailConcurrencyDefault } from "../features/settings/settings.defaults";
import { navigationItems, type AppPage } from "./navigation";

export interface RecentMatchCacheInfo {
  source: "local" | "empty";
  status: "fresh" | "stale" | "empty";
  updatedAt?: string;
  ageSeconds: number;
  ttlSeconds: number;
  count: number;
}

export function cachedDetailsForGameIds(gameIds: string[], platformId = "unknown") {
  const cached = gameIds
    .map((gameId) => loadMatchDetailCache({ platformId, gameId }))
    .filter((item): item is MatchDetail => Boolean(item));
  const cachedIds = new Set(cached.map((item) => item.gameId));
  return {
    cached,
    missing: gameIds.filter((gameId) => !cachedIds.has(gameId)),
  };
}

export async function fetchMatchDetails(
  gameIds: string[],
  options: {
    regionHint?: string;
    platformId?: string;
    puuid?: string;
    expectedSource?: MatchDetailRequest["expectedSource"];
    gameVersion?: string;
    concurrency?: number;
    priority?: RequestPriority;
  } = {},
): Promise<MatchDetail[]> {
  const requestedConcurrency = options.concurrency ?? detailConcurrencyDefault;
  const concurrency = Math.max(1, Math.min(requestedConcurrency || 1, gameIds.length || 1));
  const next = [...gameIds];
  const workers = Array.from({ length: concurrency }, async () => {
    const settled: PromiseSettledResult<MatchDetail>[] = [];
    while (next.length) {
      const gameId = next.shift();
      if (!gameId) continue;
      const result = await Promise.allSettled([getFullMatchDetail({
        gameId,
        platformId: options.platformId,
        puuid: options.puuid,
        expectedSource: options.expectedSource,
        gameVersion: options.gameVersion,
      }, options.priority)]);
      const item = result[0];
      if (item?.status === "fulfilled") {
        cacheAndReportMatchDetail(item.value, options);
        settled.push({ status: "fulfilled", value: item.value });
      } else if (item) {
        settled.push(item);
      }
    }
    return settled;
  });
  return (await Promise.allSettled(workers))
    .flatMap((worker) => worker.status === "fulfilled" ? worker.value : [])
    .filter((result): result is PromiseFulfilledResult<MatchDetail> => result.status === "fulfilled")
    .map((result) => result.value);
}

export function ongoingRecentMatchesForPuuid(
  snapshot: CurrentGameSnapshot | undefined,
  puuid?: string,
): RecentMatch[] {
  const key = normalizePuuidKey(puuid);
  if (!snapshot || !key) return [];
  const player = snapshot.teams
    .flatMap((team) => team.players)
    .find((item) => normalizePuuidKey(item.puuid) === key);
  return (player?.stats?.recent ?? []).map((match) => ongoingRecentToRecentMatch(match, snapshot)).slice(0, 20);
}

export function pageRequiresLeague(page: AppPage): boolean {
  return Boolean(navigationItems.find((item) => item.id === page)?.requiresLeague);
}

export function localMatchCacheInfoFromSnapshot(snapshot: LeagueSnapshot): RecentMatchCacheInfo {
  const collectedAt = Date.parse(snapshot.collectedAt);
  return localMatchCacheInfo(snapshot.matches, Number.isFinite(collectedAt) ? collectedAt : Date.now());
}

export function localMatchCacheInfoFromCache(cache: CachedMatchHistory): RecentMatchCacheInfo {
  return localMatchCacheInfo(cache.matches, cache.updatedAt);
}

export function localMatchCacheInfo(matches: RecentMatch[], updatedAt: number): RecentMatchCacheInfo {
  const ttlSeconds = Math.round(matchHistoryFreshMs / 1000);
  const ageSeconds = Math.max(0, Math.round((Date.now() - updatedAt) / 1000));
  return {
    source: matches.length ? "local" : "empty",
    status: matches.length ? ageSeconds > ttlSeconds ? "stale" : "fresh" : "empty",
    updatedAt: Number.isFinite(updatedAt) ? new Date(updatedAt).toISOString() : undefined,
    ageSeconds,
    ttlSeconds,
    count: matches.length,
  };
}

export function isLeagueClientConnected(state: GameClientState): boolean {
  return state.connectionStatus === "connected"
    || state.phase === "ready"
    || state.phase === "champ-select"
    || state.phase === "game-start"
    || state.phase === "in-game";
}

export function isLeagueUnavailableError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /not running|unavailable|connection failed|League Client is not running/i.test(message);
}

function ongoingRecentToRecentMatch(
  match: CurrentGameRecentMatch,
  snapshot?: CurrentGameSnapshot,
): RecentMatch {
  return {
    gameId: match.gameId,
    historySource: match.historySource,
    queueId: match.queueId,
    mapId: match.mapId ?? snapshot?.mapId ?? 11,
    gameMode: match.gameMode ?? snapshot?.gameMode ?? "CLASSIC",
    gameType: "MATCHED_GAME",
    teamPosition: match.teamPosition,
    championId: match.championId,
    win: match.win,
    kills: match.kills,
    deaths: match.deaths,
    assists: match.assists,
    itemIds: [],
    creepScore: match.creepScore ?? 0,
    damageToChampions: match.damageToChampions,
    goldEarned: match.goldEarned ?? 0,
    visionScore: 0,
    spellIds: [],
    perkIds: [],
    augmentIds: [],
    primaryStyleId: 0,
    subStyleId: 0,
    killParticipation: 0,
    damageShare: 0,
    allyChampionIds: [],
    enemyChampionIds: [],
    allyRoster: [],
    enemyRoster: [],
    durationSeconds: match.durationSeconds ?? 0,
    startedAt: match.startedAt,
  };
}
