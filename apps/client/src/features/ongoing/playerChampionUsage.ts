import type { ChampionMasteryEntry, CurrentGamePlayerStats } from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import { getChampionIconUrl } from "../../shared/assets/lolAssetResolver";

export type ChampionUsageMode = "none" | "recent" | "mastery";

export type ChampionMasteryVM = ChampionMasteryEntry;

// 参考 Akari rabi.2 Ik=60 / sky ow=60：该徽章表示英雄成就等级，而非近期胜场或成就点数。
export const championMasteryStarLevel = 60;
export function hasChampionMasteryStar(mastery?: Pick<ChampionMasteryVM, "championLevel"> | null): boolean {
  return Boolean(mastery && Number.isFinite(mastery.championLevel) && mastery.championLevel >= championMasteryStarLevel);
}

const gradeOrder = ["S+", "S", "S-", "A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "D-"];
export function sortedMasteryGrades(grades?: readonly string[] | null): string[] {
  return [...new Set(grades ?? [])].sort((left, right) => {
    const leftIndex = gradeOrder.indexOf(left), rightIndex = gradeOrder.indexOf(right);
    return leftIndex === -1 && rightIndex === -1 ? 0 : leftIndex === -1 ? 1 : rightIndex === -1 ? -1 : leftIndex - rightIndex;
  });
}

export function masteryLastPlayedDate(value?: number | string): string | undefined {
  if (value === undefined || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  const timestamp = Number.isFinite(numeric) ? numeric < 10_000_000_000 ? numeric * 1000 : numeric : value;
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime()) || (Number.isFinite(numeric) && numeric <= 0)) return undefined;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export interface PlayerChampionUsageVM {
  id: number;
  name: string;
  iconUrl: string;
  count?: number;
  wins?: number;
  losses?: number;
  winRate?: number;
  mastery?: Omit<ChampionMasteryVM, "championId"> | null;
  ringColor?: string;
}

type ChampionAnalysisVM = {
  championId: number;
  games: number;
  wins: number;
};

const winRingColor = "#2368ca";
const lossRingColor = "#c94f4f";

function toMasteryMap(mastery: ChampionMasteryVM[] | Record<number, ChampionMasteryVM> | null | undefined): Record<number, ChampionMasteryVM> {
  if (!mastery) return {};
  if (Array.isArray(mastery)) {
    return Object.fromEntries(mastery.map((entry) => [entry.championId, entry]));
  }
  return mastery;
}

function toChampionUsage(
  championId: number,
  analysis: ChampionAnalysisVM | undefined,
  mastery: ChampionMasteryVM | undefined,
  championNames?: ReadonlyMap<number, string>,
): PlayerChampionUsageVM {
  const wins = analysis?.wins;
  const count = analysis?.games;
  const winRate = count ? (wins ?? 0) / count : undefined;
  return {
    id: championId,
    name: championName(championId, championNames),
    iconUrl: getChampionIconUrl(championId),
    count,
    wins,
    losses: count !== undefined && wins !== undefined ? Math.max(0, count - wins) : undefined,
    winRate,
    mastery: mastery
      ? {
        championLevel: mastery.championLevel,
        championPoints: mastery.championPoints,
        milestoneGrades: sortedMasteryGrades(mastery.milestoneGrades),
        highestGrade: mastery.highestGrade,
        championSeasonMilestone: mastery.championSeasonMilestone,
        lastPlayTime: mastery.lastPlayTime,
      }
      : null,
    ringColor: winRate === undefined ? undefined : winRate >= 0.5 ? winRingColor : lossRingColor,
  };
}

export function buildPlayerChampionUsage(input: {
  mode: ChampionUsageMode;
  playerStats?: CurrentGamePlayerStats | null;
  championMastery?: ChampionMasteryVM[] | Record<number, ChampionMasteryVM> | null;
  championNames?: ReadonlyMap<number, string>;
  max?: number;
}): PlayerChampionUsageVM[] {
  const max = input.max ?? 9;
  if (input.mode === "none") return [];

  const masteryByChampion = toMasteryMap(input.championMastery);
  const analysisByChampion = Object.fromEntries(
    (input.playerStats?.champions ?? []).map((entry) => [entry.championId, entry]),
  ) as Record<number, ChampionAnalysisVM | undefined>;

  if (input.mode === "recent") {
    return (input.playerStats?.champions ?? [])
      .slice()
      .sort((left, right) => right.games - left.games || right.wins - left.wins)
      .slice(0, max)
      .map((entry) => toChampionUsage(entry.championId, entry, masteryByChampion[entry.championId], input.championNames));
  }

  return Object.values(masteryByChampion)
    .sort((left, right) => right.championPoints - left.championPoints)
    .slice(0, max)
    .map((entry) => toChampionUsage(entry.championId, analysisByChampion[entry.championId], entry, input.championNames));
}
