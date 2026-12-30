import type { RankQueueType, SeasonRankRecord } from "./rankHistory.types";

const CACHE_SCHEMA = 1;

export interface RankHistoryCacheEntry {
  schema: typeof CACHE_SCHEMA;
  savedAt: number;
  records: SeasonRankRecord[];
}

export function rankHistoryCacheKey(
  platformId: string,
  puuid: string,
  queueType: RankQueueType,
): string {
  return `rank-history:${platformId}:${puuid}:${queueType}`;
}

function isRecord(value: unknown): value is SeasonRankRecord {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SeasonRankRecord>;
  return typeof candidate.season?.id === "string"
    && (candidate.queueType === "RANKED_SOLO_5x5" || candidate.queueType === "RANKED_FLEX_SR")
    && ["available", "unranked"].includes(candidate.status ?? "")
    && ["riot", "lcu", "sgp", "wegame", "external", "leaguerift-archive"].includes(candidate.source ?? "");
}

export function readRankHistoryCache(
  platformId: string,
  puuid: string,
  queueType: RankQueueType,
): RankHistoryCacheEntry | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(rankHistoryCacheKey(platformId, puuid, queueType));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<RankHistoryCacheEntry>;
    if (parsed.schema !== CACHE_SCHEMA || !Array.isArray(parsed.records)) return undefined;
    return {
      schema: CACHE_SCHEMA,
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : 0,
      records: parsed.records.filter(isRecord).filter((record) => record.queueType === queueType),
    };
  } catch {
    return undefined;
  }
}

export function writeRankHistoryCache(
  platformId: string,
  puuid: string,
  queueType: RankQueueType,
  records: SeasonRankRecord[],
  savedAt = Date.now(),
): void {
  try {
    globalThis.localStorage?.setItem(
      rankHistoryCacheKey(platformId, puuid, queueType),
      JSON.stringify({ schema: CACHE_SCHEMA, savedAt, records } satisfies RankHistoryCacheEntry),
    );
  } catch {
    // 无痕模式或存储空间不足时不得阻塞历史记录渲染。
  }
}
