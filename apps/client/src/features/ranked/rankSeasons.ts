import type {
  RankHistoryTimelineRow,
  RankQueueType,
  RankSeasonKey,
  SeasonRankRecord,
} from "./rankHistory.types";

const legacy = Array.from({ length: 12 }, (_, index): RankSeasonKey => {
  const legacySeason = index + 1;
  const year = 2010 + legacySeason;
  return {
    id: `legacy-s${legacySeason}`,
    era: "legacy",
    year,
    legacySeason,
    displayName: `S${legacySeason}`,
    sortValue: year * 100,
  };
});

const splitSeasons: RankSeasonKey[] = [
  { id: "s13-split-1", era: "split", year: 2023, legacySeason: 13, split: 1, displayName: "S13 · Split 1", sortValue: 202301 },
  { id: "s13-split-2", era: "split", year: 2023, legacySeason: 13, split: 2, displayName: "S13 · Split 2", sortValue: 202302 },
  { id: "s14-split-1", era: "split", year: 2024, legacySeason: 14, split: 1, displayName: "S14 · Split 1", sortValue: 202401 },
  { id: "s14-split-2", era: "split", year: 2024, legacySeason: 14, split: 2, displayName: "S14 · Split 2", sortValue: 202402 },
  { id: "s14-split-3", era: "split", year: 2024, legacySeason: 14, split: 3, displayName: "S14 · Split 3", sortValue: 202403 },
];

const annual = [2025, 2026].flatMap((year) =>
  [1, 2, 3].map((annualSeason): RankSeasonKey => ({
    id: `${year}-season-${annualSeason}`,
    era: "annual-season",
    year,
    annualSeason,
    displayName: `${year} · Season ${annualSeason}`,
    sortValue: year * 100 + annualSeason,
  })),
);

export const RANK_SEASONS: readonly RankSeasonKey[] = [
  ...legacy,
  ...splitSeasons,
  ...annual,
].sort((left, right) => left.sortValue - right.sortValue);

export const CURRENT_RANK_SEASON = RANK_SEASONS.find(
  (season) => season.id === "2026-season-3",
)!;

export function isQueueAvailable(
  season: RankSeasonKey,
  queueType: RankQueueType,
): boolean {
  if (queueType === "RANKED_SOLO_5x5") return true;
  if (season.era === "legacy") return (season.legacySeason ?? 0) >= 7;
  return true;
}

export function previousRankSeason(season: RankSeasonKey): RankSeasonKey | undefined {
  const index = RANK_SEASONS.findIndex((candidate) => candidate.id === season.id);
  return index > 0 ? RANK_SEASONS[index - 1] : undefined;
}

export function buildTimelineRows(
  queueType: RankQueueType,
  records: readonly SeasonRankRecord[],
): RankHistoryTimelineRow[] {
  const recordBySeason = new Map(records.map((record) => [record.season.id, record]));
  return [...RANK_SEASONS]
    .sort((left, right) => right.sortValue - left.sortValue)
    .map((season) => {
      const record = recordBySeason.get(season.id);
      if (record) return record;
      return {
        season,
        queueType,
        status: isQueueAvailable(season, queueType) ? "not-found" : "queue-not-existed",
      };
    });
}
