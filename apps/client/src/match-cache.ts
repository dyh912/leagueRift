import type {
  FriendRankingEntry,
  LeagueSnapshot,
  MatchCoreDetail,
  MatchDetail,
  MatchTimelineDetail,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { cacheTtl } from "./cache-policy";

// v1 缓存中可能包含已丢弃嵌套符文页信息的 SGP 摘要。
const cacheVersion = 2;
const lastHistoryKey = "leaguerift:match-history:last:v1";
const detailIndexKey = "leaguerift:match-detail:index:v1";
const maxCachedMatches = 200;
const maxCachedDetails = 256;
/** 有意限制 L2 缓存上限，使十人对局浏览时的内存占用可控。 */
export const maxCachedCores = 128;
const maxCachedSummaries = 256;
const detailTtlMs = cacheTtl("matchDetails");
export const matchHistoryFreshMs = cacheTtl("matchSummary");
export const friendHistoryFreshMs = cacheTtl("matchSummary");
const maxFriendHistoryMemoryEntries = 32;
const friendHistoryMemoryCache = new Map<string, CachedMatchHistory>();
const gameSummaryLru = new Map<string, RecentMatch>();
const gameCoreLru = new Map<string, CachedCore>();
const gameDetailLru = new Map<string, CachedDetail>();
const timelineLru = new Map<string, { value: MatchTimelineDetail; approximateBytes: number; updatedAt: number }>();
const maxTimelineBytes = 32 * 1024 * 1024;
let timelineBytes = 0;
const cacheCounters = { summaryHit: 0, summaryMiss: 0, detailHit: 0, detailMiss: 0, timelineHit: 0, timelineMiss: 0, evictionCount: 0 };

export function getMatchCacheStats() {
  return { ...cacheCounters, memoryBytes: timelineBytes };
}

export function getMatchCacheRuntimeStats(): {
  coreEntries: number;
  detailEntries: number;
  timelineEntries: number;
  timelineBytes: number;
  coreLimit: number;
  timelineLimit: number;
} {
  return {
    coreEntries: gameCoreLru.size,
    detailEntries: gameDetailLru.size,
    timelineEntries: timelineLru.size,
    timelineBytes,
    coreLimit: maxCachedCores,
    timelineLimit: maxTimelineBytes,
  };
}

export interface CachedMatchHistory {
  version: typeof cacheVersion;
  source: "league" | "friend" | "api";
  ownerKey: string;
  account?: LeagueSnapshot["account"];
  ranked?: LeagueSnapshot["ranked"];
  champions?: LeagueSnapshot["champions"];
  assets?: LeagueSnapshot["assets"];
  championMastery?: LeagueSnapshot["championMastery"];
  matches: RecentMatch[];
  hasMore: boolean;
  updatedAt: number;
}

interface CachedDetail {
  version: typeof cacheVersion;
  platformId: string;
  gameId: string;
  detail: MatchDetail;
  updatedAt: number;
}

interface CachedCore {
  version: typeof cacheVersion;
  platformId: string;
  gameId: string;
  detail: MatchCoreDetail;
  updatedAt: number;
}

interface DetailIndexEntry {
  platformId: string;
  gameId: string;
  updatedAt: number;
}

export interface MatchDetailCacheKey {
  platformId: string;
  gameId: string;
}

export function loadLastMatchHistoryCache(): CachedMatchHistory | undefined {
  const ownerKey = readString(lastHistoryKey);
  return ownerKey ? loadMatchHistoryCache(ownerKey) : undefined;
}

export function loadMatchHistoryCache(ownerKey: string): CachedMatchHistory | undefined {
  const value = validHistory(readJson<CachedMatchHistory>(historyStorageKey(ownerKey)));
  cacheCounters[value ? "summaryHit" : "summaryMiss"] += 1;
  return value;
}

export function saveLeagueSnapshotCache(
  snapshot: LeagueSnapshot,
  matches = snapshot.matches,
  hasMore = snapshot.matches.length >= 20,
): void {
  saveMatchHistoryCache({
    source: "league",
    ownerKey: snapshot.account.puuid,
    account: snapshot.account,
    ranked: snapshot.ranked,
    champions: snapshot.champions,
    assets: snapshot.assets,
    championMastery: snapshot.championMastery,
    matches,
    hasMore,
  });
}

export function saveMatchHistoryCache(input: Omit<CachedMatchHistory, "version" | "updatedAt">): void {
  const ownerKey = input.ownerKey.trim();
  if (!ownerKey || !input.matches.length) return;
  const payload: CachedMatchHistory = {
    ...input,
    ownerKey,
    version: cacheVersion,
    matches: uniqueMatches(input.matches).slice(0, maxCachedMatches),
    updatedAt: Date.now(),
  };
  writeJson(historyStorageKey(ownerKey), payload);
  writeString(lastHistoryKey, ownerKey);
  rememberSummaryMemory(payload.source, ownerKey, payload.matches);
}

export function friendHistoryCacheKey(friend: Pick<FriendRankingEntry, "id" | "platformId">): string {
  return `${friend.platformId || "current"}:${friend.id}`;
}

export function loadFriendMatchHistoryCache(friendKey: string): CachedMatchHistory | undefined {
  const memory = validHistory(friendHistoryMemoryCache.get(friendKey));
  if (memory) {
    cacheCounters.summaryHit += 1;
    rememberFriendHistoryMemory(friendKey, memory);
    return memory;
  }
  const stored = validHistory(readJson<CachedMatchHistory>(friendStorageKey(friendKey)));
  if (stored) rememberFriendHistoryMemory(friendKey, stored);
  cacheCounters[stored ? "summaryHit" : "summaryMiss"] += 1;
  return stored;
}

export function saveFriendMatchHistoryCache(
  friendKey: string,
  matches: RecentMatch[],
  hasMore: boolean,
): void {
  const ownerKey = friendKey.trim();
  if (!ownerKey || !matches.length) return;
  const payload: CachedMatchHistory = {
    version: cacheVersion,
    source: "friend",
    ownerKey,
    matches: uniqueMatches(matches).slice(0, maxCachedMatches),
    hasMore,
    updatedAt: Date.now(),
  };
  rememberFriendHistoryMemory(ownerKey, payload);
  writeJson(friendStorageKey(ownerKey), payload);
  rememberSummaryMemory(payload.source, ownerKey, payload.matches);
}

export function cachedHistoryToLeagueSnapshot(cache: CachedMatchHistory): LeagueSnapshot | undefined {
  if (!cache.account) return undefined;
  return {
    phase: "ready",
    account: cache.account,
    ranked: cache.ranked ?? [],
    matches: cache.matches,
    friends: [],
    champions: cache.champions,
    assets: cache.assets,
    championMastery: cache.championMastery,
    collectedAt: new Date(cache.updatedAt).toISOString(),
  };
}

export function isFreshCache(cache: CachedMatchHistory | undefined, ttlMs: number): boolean {
  return Boolean(cache && Date.now() - cache.updatedAt < ttlMs);
}

export function loadMatchDetailCache({ platformId, gameId }: MatchDetailCacheKey): MatchDetail | undefined {
  const normalizedPlatformId = normalizePlatformId(platformId);
  for (const [key, cached] of gameDetailLru) {
    if (cached.platformId !== normalizedPlatformId || cached.gameId !== gameId) continue;
    if (!validDetail(cached)) {
      gameDetailLru.delete(key);
      continue;
    }
    touchDetailMemory(key, cached);
    cacheCounters.detailHit += 1;
    return cached.detail;
  }
  cacheCounters.detailMiss += 1;
  return undefined;
}

/** L2 缓存：不含时间线与事件帧的精简对局核心数据。 */
export function loadMatchCoreCache({ platformId, gameId }: MatchDetailCacheKey): MatchCoreDetail | undefined {
  const key = detailCacheKey({ platformId, gameId });
  const cached = gameCoreLru.get(key);
  const valid = validCore(cached);
  if (!valid) {
    gameCoreLru.delete(key);
    cacheCounters.detailMiss += 1;
    return undefined;
  }
  cacheCounters.detailHit += 1;
  gameCoreLru.delete(key);
  gameCoreLru.set(key, valid);
  return valid.detail;
}

export function saveMatchCoreCache({ platformId, detail }: { platformId: string; detail: MatchCoreDetail }): void {
  const normalizedPlatformId = normalizePlatformId(platformId || detail.platformId || "unknown");
  if (!detail.gameId || !normalizedPlatformId) return;
  const key = detailCacheKey({ platformId: normalizedPlatformId, gameId: detail.gameId });
  gameCoreLru.delete(key);
  gameCoreLru.set(key, {
    version: cacheVersion,
    platformId: normalizedPlatformId,
    gameId: detail.gameId,
    detail,
    updatedAt: Date.now(),
  });
  while (gameCoreLru.size > maxCachedCores) {
    const oldest = gameCoreLru.keys().next().value as string | undefined;
    if (!oldest) break;
    gameCoreLru.delete(oldest);
    cacheCounters.evictionCount += 1;
  }
}

export function saveMatchDetailCache({ platformId, detail }: { platformId: string; detail: MatchDetail }): void {
  const normalizedPlatformId = normalizePlatformId(platformId || detail.platformId || "unknown");
  if (!detail.gameId || !normalizedPlatformId) return;
  saveMatchCoreCache({
    platformId: normalizedPlatformId,
    detail: {
      gameId: detail.gameId,
      platformId: detail.platformId,
      gameSource: detail.gameSource,
      game: detail.game,
    },
  });
  const cached = {
    version: cacheVersion,
    platformId: normalizedPlatformId,
    gameId: detail.gameId,
    detail,
    updatedAt: Date.now(),
  } satisfies CachedDetail;
  // 完整时间线仅保留在应用会话期 LRU 中，切勿序列化写入
  // 同步的 localStorage，以免在面对大型事件与时间线帧数据时
  // 阻塞渲染线程。
  touchDetailMemory(detailCacheKey({ platformId: normalizedPlatformId, gameId: detail.gameId }), cached);
}

export function loadMatchTimelineCache({ platformId, gameId }: MatchDetailCacheKey): MatchTimelineDetail | undefined {
  const key = detailCacheKey({ platformId, gameId });
  const cached = timelineLru.get(key);
  if (!cached || Date.now() - cached.updatedAt > cacheTtl("timeline")) {
    if (cached) timelineBytes -= cached.approximateBytes;
    timelineLru.delete(key);
    cacheCounters.timelineMiss += 1;
    return undefined;
  }
  cacheCounters.timelineHit += 1;
  timelineLru.delete(key);
  timelineLru.set(key, cached);
  return cached.value;
}

export function saveMatchTimelineCache({ platformId, timeline }: { platformId: string; timeline: MatchTimelineDetail }): void {
  if (!timeline.gameId || !platformId || timeline.timelineSource === "none") return;
  const key = detailCacheKey({ platformId, gameId: timeline.gameId });
  const approximateBytes = estimateTimelineBytes(timeline.timeline);
  const previous = timelineLru.get(key);
  if (previous) timelineBytes -= previous.approximateBytes;
  timelineLru.delete(key);
  timelineLru.set(key, { value: timeline, approximateBytes, updatedAt: Date.now() });
  timelineBytes += approximateBytes;
  while (timelineBytes > maxTimelineBytes && timelineLru.size > 1) {
    const oldest = timelineLru.keys().next().value as string | undefined;
    if (!oldest) break;
    const entry = timelineLru.get(oldest);
    timelineLru.delete(oldest);
    if (entry) timelineBytes -= entry.approximateBytes;
    cacheCounters.evictionCount += 1;
  }
}

export function clearMatchDetailCache(): void {
  gameCoreLru.clear();
  gameDetailLru.clear();
  timelineLru.clear();
  timelineBytes = 0;
  const indexed = readDetailIndex();
  for (const entry of indexed) {
    removeItem(detailStorageKey({ platformId: entry.platformId, gameId: entry.gameId }));
  }
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) =>
      window.localStorage.key(index),
    ).filter((key): key is string => Boolean(key?.startsWith("leaguerift:match-detail:")));
    for (const key of keys) {
      removeItem(key);
    }
  } catch {
    // 本地存储清理按尽力原则执行；运行时状态仍会被清空。
  }
  removeItem(detailIndexKey);
}

function estimateTimelineBytes(value: unknown): number {
  if (!value || typeof value !== "object") return 32;
  if (Array.isArray(value)) return 24 + value.reduce((total, item) => total + estimateTimelineBytes(item), 0);
  return 32 + Object.entries(value).reduce((total, [key, item]) => total + key.length * 2 + estimateTimelineBytes(item), 0);
}

function validDetail(cache: CachedDetail | undefined): CachedDetail | undefined {
  if (!cache || cache.version !== cacheVersion || !cache.platformId || Date.now() - cache.updatedAt > detailTtlMs) return undefined;
  return cache;
}

function validCore(cache: CachedCore | undefined): CachedCore | undefined {
  if (!cache || cache.version !== cacheVersion || !cache.platformId || Date.now() - cache.updatedAt > detailTtlMs) return undefined;
  return cache;
}

function touchDetailMemory(cacheKey: string, cache: CachedDetail): void {
  gameDetailLru.delete(cacheKey);
  gameDetailLru.set(cacheKey, cache);
  while (gameDetailLru.size > maxCachedDetails) {
    const oldest = gameDetailLru.keys().next().value as string | undefined;
    if (!oldest) break;
    gameDetailLru.delete(oldest);
    cacheCounters.evictionCount += 1;
  }
}

function rememberSummaryMemory(source: CachedMatchHistory["source"], ownerKey: string, matches: RecentMatch[]): void {
  for (const match of matches) {
    const key = `${source}:${ownerKey}:${match.gameId}`;
    gameSummaryLru.delete(key);
    gameSummaryLru.set(key, match);
  }
  while (gameSummaryLru.size > maxCachedSummaries) {
    const oldest = gameSummaryLru.keys().next().value as string | undefined;
    if (!oldest) break;
    gameSummaryLru.delete(oldest);
    cacheCounters.evictionCount += 1;
  }
}

function detailCacheKey(key: MatchDetailCacheKey): string {
  return `${normalizePlatformId(key.platformId)}:${key.gameId}`;
}

export function mergeMatches(first: RecentMatch[], second: RecentMatch[]): RecentMatch[] {
  return uniqueMatches([...first, ...second])
    .sort((left, right) => right.startedAt - left.startedAt)
    .slice(0, maxCachedMatches);
}

function validHistory(cache: CachedMatchHistory | undefined): CachedMatchHistory | undefined {
  if (!cache || cache.version !== cacheVersion || !Array.isArray(cache.matches)) return undefined;
  return cache.matches.length ? cache : undefined;
}

function rememberFriendHistoryMemory(key: string, cache: CachedMatchHistory): void {
  friendHistoryMemoryCache.delete(key);
  friendHistoryMemoryCache.set(key, cache);
  while (friendHistoryMemoryCache.size > maxFriendHistoryMemoryEntries) {
    const oldest = friendHistoryMemoryCache.keys().next().value as string | undefined;
    if (!oldest) break;
    friendHistoryMemoryCache.delete(oldest);
    cacheCounters.evictionCount += 1;
  }
}

function uniqueMatches(matches: RecentMatch[]): RecentMatch[] {
  const seen = new Set<string>();
  const result: RecentMatch[] = [];
  for (const match of matches) {
    if (!match?.gameId || seen.has(match.gameId)) continue;
    seen.add(match.gameId);
    result.push(match);
  }
  return result;
}

function historyStorageKey(ownerKey: string): string {
  return `leaguerift:match-history:${encodeURIComponent(ownerKey)}:v1`;
}

function friendStorageKey(friendKey: string): string {
  return `leaguerift:friend-history:${encodeURIComponent(friendKey)}:v1`;
}

function detailStorageKey(key: MatchDetailCacheKey): string {
  return `leaguerift:match-detail:${encodeURIComponent(detailCacheKey(key))}:v1`;
}

function normalizePlatformId(platformId: string | undefined): string {
  return typeof platformId === "string" ? platformId.trim().toUpperCase() || "unknown" : "unknown";
}

function readDetailIndex(): DetailIndexEntry[] {
  const value = readJson<DetailIndexEntry[]>(detailIndexKey);
  return Array.isArray(value) ? value : [];
}

function readJson<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 缓存写入按尽力原则执行；界面绝不能依赖本地存储配额。
  }
}

function readString(key: string): string | undefined {
  try {
    return window.localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
}

function writeString(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 仅尽力执行。
  }
}

function removeItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // 仅尽力执行。
  }
}
