import type { RankHistorySnapshot, LeagueSnapshot } from "@leaguerift/game-bridge";
import {
  CURRENT_RANK_SEASON,
  RANK_SEASONS,
  isQueueAvailable,
  previousRankSeason,
} from "./rankSeasons";
import type {
  RankQueueType,
  RankRecordSource,
  SeasonRankRecord,
} from "./rankHistory.types";

type RankedEntry = LeagueSnapshot["ranked"][number];

export interface RankHistoryProviderContext {
  queueType: RankQueueType;
  homeRanked: LeagueSnapshot["ranked"];
  refreshed?: RankHistorySnapshot;
}

export interface RankHistoryProvider {
  getRecords(context: RankHistoryProviderContext): Promise<SeasonRankRecord[]>;
}

function parseRecordedAt(snapshot?: RankHistorySnapshot): number | undefined {
  if (!snapshot) return undefined;
  const value = Date.parse(snapshot.collectedAt);
  return Number.isFinite(value) ? value : undefined;
}

function normalizedTier(value?: string | null): string | undefined {
  const tier = value?.trim().toUpperCase();
  return tier || undefined;
}

function isExplicitlyUnranked(...tiers: Array<string | null | undefined>): boolean {
  const normalized = tiers.map(normalizedTier).filter(Boolean);
  return normalized.some((tier) => ["NA", "NONE", "UNRANKED"].includes(tier!));
}

function sourceOf(entry: RankedEntry): RankRecordSource | undefined {
  return entry.source;
}

export class CurrentRankProvider implements RankHistoryProvider {
  async getRecords({ queueType, homeRanked, refreshed }: RankHistoryProviderContext): Promise<SeasonRankRecord[]> {
    const entry = refreshed?.ranked.find((candidate) => candidate.queue === queueType)
      ?? homeRanked.find((candidate) => candidate.queue === queueType);
    if (!entry) return [];
    const source = sourceOf(entry);
    if (!source) return [];
    const status = isExplicitlyUnranked(entry.tier) ? "unranked" : "available";
    return [{
      season: CURRENT_RANK_SEASON,
      queueType,
      endTier: status === "available" ? entry.tier : null,
      endDivision: status === "available" ? entry.division : null,
      endLp: status === "available" ? entry.leaguePoints : null,
      games: entry.wins + entry.losses,
      wins: entry.wins,
      losses: entry.losses,
      status,
      source,
      recordedAt: parseRecordedAt(refreshed),
    }];
  }
}

export class PreviousSeasonProvider implements RankHistoryProvider {
  async getRecords({ queueType, homeRanked, refreshed }: RankHistoryProviderContext): Promise<SeasonRankRecord[]> {
    const entry = refreshed?.ranked.find((candidate) => candidate.queue === queueType)
      ?? homeRanked.find((candidate) => candidate.queue === queueType);
    const season = previousRankSeason(CURRENT_RANK_SEASON);
    if (!entry || !season) return [];
    const source = sourceOf(entry);
    if (!source) return [];

    const endTier = normalizedTier(entry.previousSeasonEndTier);
    const peakTier = normalizedTier(entry.previousSeasonHighestTier);
    if (!endTier && !peakTier) return [];

    const validEndTier = endTier && !isExplicitlyUnranked(endTier) ? endTier : undefined;
    const validPeakTier = peakTier && !isExplicitlyUnranked(peakTier) ? peakTier : undefined;
    const status = validEndTier || validPeakTier ? "available" : "unranked";
    return [{
      season,
      queueType,
      endTier: validEndTier ?? null,
      endDivision: validEndTier ? entry.previousSeasonEndDivision : null,
      endLp: validEndTier ? entry.previousSeasonEndLeaguePoints : null,
      peakTier: validPeakTier ?? null,
      peakDivision: validPeakTier ? entry.previousSeasonHighestDivision : null,
      peakLp: validPeakTier ? entry.previousSeasonHighestLeaguePoints : null,
      status,
      source,
      recordedAt: parseRecordedAt(refreshed),
    }];
  }
}

export class HistoricalRankProvider implements RankHistoryProvider {
  async getRecords({ queueType, refreshed }: RankHistoryProviderContext): Promise<SeasonRankRecord[]> {
    return (refreshed?.historical ?? []).flatMap((entry): SeasonRankRecord[] => {
      const season = RANK_SEASONS.find((candidate) => candidate.id === entry.seasonId);
      if (entry.queueType !== queueType || !season || !isQueueAvailable(season, queueType)) return [];
      return [{
        season, queueType, status: entry.status, source: entry.source,
        endTier: entry.tier, endDivision: entry.division, endLp: entry.leaguePoints,
        games: entry.games, wins: entry.wins, losses: entry.losses,
        recordedAt: parseRecordedAt(refreshed),
      }];
    });
  }
}

/** 供显式导入 LeagueRift 归档的历史段位记录使用的扩展点。 */
export class LeagueRiftArchiveProvider implements RankHistoryProvider {
  async getRecords(): Promise<SeasonRankRecord[]> {
    return [];
  }
}

const DEFAULT_PROVIDERS: RankHistoryProvider[] = [
  new CurrentRankProvider(),
  new PreviousSeasonProvider(),
  new HistoricalRankProvider(),
  new LeagueRiftArchiveProvider(),
];

function sourcePriority(source: RankRecordSource): number {
  if (source === "riot" || source === "lcu" || source === "sgp") return 3;
  if (source === "leaguerift-archive" || source === "wegame") return 2;
  return 1;
}

function detailCount(record: SeasonRankRecord): number {
  return [
    record.endTier, record.endDivision, record.endLp,
    record.peakTier, record.peakDivision, record.peakLp,
    record.games, record.wins, record.losses,
  ].filter((value) => value !== undefined && value !== null).length;
}

export function mergeRankHistoryRecords(
  ...recordSets: readonly SeasonRankRecord[][]
): SeasonRankRecord[] {
  const merged = new Map<string, SeasonRankRecord>();
  for (const record of recordSets.flat()) {
    const key = `${record.season.id}:${record.queueType}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, record);
      continue;
    }
    const incomingPriority = sourcePriority(record.source);
    const existingPriority = sourcePriority(existing.source);
    const incomingWins = incomingPriority > existingPriority
      || (incomingPriority === existingPriority && (
        (record.recordedAt ?? 0) > (existing.recordedAt ?? 0)
        || ((record.recordedAt ?? 0) === (existing.recordedAt ?? 0)
          && detailCount(record) >= detailCount(existing))
      ));
    const preferred = incomingWins ? record : existing;
    const fallback = incomingWins ? existing : record;
    const sameEndTier = preferred.endTier === fallback.endTier;
    const samePeakTier = preferred.peakTier === fallback.peakTier;
    const unranked = preferred.status === "unranked";
    merged.set(key, {
      ...fallback,
      ...preferred,
      endTier: unranked ? null : preferred.endTier ?? fallback.endTier,
      endDivision: unranked ? null : preferred.endTier
        ? preferred.endDivision ?? (sameEndTier ? fallback.endDivision : null)
        : fallback.endDivision,
      endLp: unranked ? null : preferred.endTier
        ? preferred.endLp ?? (sameEndTier ? fallback.endLp : null)
        : fallback.endLp,
      peakTier: unranked ? null : preferred.peakTier ?? fallback.peakTier,
      peakDivision: unranked ? null : preferred.peakTier
        ? preferred.peakDivision ?? (samePeakTier ? fallback.peakDivision : null)
        : fallback.peakDivision,
      peakLp: unranked ? null : preferred.peakTier
        ? preferred.peakLp ?? (samePeakTier ? fallback.peakLp : null)
        : fallback.peakLp,
      games: preferred.games ?? fallback.games,
      wins: preferred.wins ?? fallback.wins,
      losses: preferred.losses ?? fallback.losses,
      recordedAt: Math.max(preferred.recordedAt ?? 0, fallback.recordedAt ?? 0) || undefined,
    });
  }
  return [...merged.values()].sort((left, right) => right.season.sortValue - left.season.sortValue);
}

export class RankHistoryService {
  constructor(private readonly providers: readonly RankHistoryProvider[] = DEFAULT_PROVIDERS) {}

  async loadQueue(
    queueType: RankQueueType,
    homeRanked: LeagueSnapshot["ranked"],
    refreshed: RankHistorySnapshot | undefined,
    cachedRecords: SeasonRankRecord[],
  ): Promise<SeasonRankRecord[]> {
    const context: RankHistoryProviderContext = { queueType, homeRanked, refreshed };
    const providerRecords = await Promise.all(
      this.providers.map((provider) => provider.getRecords(context)),
    );
    const records = mergeRankHistoryRecords(cachedRecords, ...providerRecords)
      .filter((record) => record.queueType === queueType);
    return records;
  }
}
