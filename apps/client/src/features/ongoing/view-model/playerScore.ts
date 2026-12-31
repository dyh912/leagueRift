import type { CurrentGamePlayerStats, CurrentGameRecentMatch } from "@leaguerift/game-bridge";
import { isOngoingAnalysisSample } from "../ongoingSummaryCache";
import { resolveCurrentPosition } from "../resolveCurrentPosition";

export const strongPlayerScore = 65;
export const exceptionalPlayerScore = 76;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mean = (values: number[]) => values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);

export function ratioToTeam(value?: number | null, total?: number | null): number | undefined {
  if (typeof value !== "number" || typeof total !== "number" || !Number.isFinite(value)
    || !Number.isFinite(total) || value < 0 || total <= 0 || value > total) return undefined;
  return value / total;
}

function relative(value: number | undefined, expected: number): number {
  return value === undefined || !Number.isFinite(value) ? 0 : clamp(value / expected - 1, -1, 1);
}

function performancePoints(match: CurrentGameRecentMatch): number {
  const team = match.historicalTeam;
  const teamSize = Math.max(2, team?.size ?? 5);
  const role = resolveCurrentPosition({ teamPosition: match.teamPosition });
  const support = role === "UTILITY";
  const jungle = role === "JUNGLE";
  const minutes = (match.durationSeconds ?? 0) / 60;
  const participation = team?.kills && team.kills > 0
    ? Math.min(1, (match.kills + match.assists) / team.kills) : undefined;
  const vision = ratioToTeam(match.visionScore, team?.vision);
  const csPerMinute = minutes >= 5 && match.creepScore !== undefined ? match.creepScore / minutes : undefined;
  const healingPerMinute = minutes >= 5 && match.healing != null ? match.healing / minutes : undefined;
  const kda = (match.kills + match.assists) / Math.max(match.deaths, 1);
  return (match.win ? 14 : -14)
    + relative(Math.log1p(kda), Math.log1p(2.75)) * 13
    + relative(ratioToTeam(match.damageToChampions, team?.damage), (support ? 0.65 : jungle ? 0.9 : 1.1) / teamSize) * 12
    + relative(ratioToTeam(match.goldEarned, team?.gold), (support ? 0.8 : 1.05) / teamSize) * 5
    + relative(participation, support || jungle ? 0.62 : 0.52) * 10
    + relative(vision, (support ? 1.7 : 0.85) / teamSize) * 7
    + Math.max(0, relative(ratioToTeam(match.damageTaken, team?.damageTaken), 1 / teamSize)) * 3
    + Math.max(0, relative(healingPerMinute, 220)) * 2
    + relative(csPerMinute, support ? 1.5 : jungle ? 5 : 6.5) * 5;
}

/** 以 50 分为中性基准，少量战绩向基准收敛。缺少同场字段时该项没有加减分。 */
export function calcLeagueRiftScore(stats?: CurrentGamePlayerStats): number {
  if (!stats || !stats.games) return 0;
  const games = stats.recent.filter(isOngoingAnalysisSample);
  if (!games.length) return 0;
  const points = mean(games.map(performancePoints));
  const reliability = games.length / (games.length + 8);
  return Math.round(clamp(50 + points * reliability, 0, 100) * 10) / 10;
}
