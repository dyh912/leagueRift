import type { RecentMatch } from "@leaguerift/game-bridge";

export type MatchHistoryTimeRange = "all" | "24h" | "3d" | "7d" | "30d" | "custom";

export type MatchHistoryLoadOptions = {
  timeRange?: MatchHistoryTimeRange;
  customStart?: string;
  customEnd?: string;
};

export const matchHistoryPageSizeOptions = [20, 50, 100];
export const matchHistoryDefaultLoadCount = 20;
export const matchHistoryMaxLoadCount = 200;
export const matchHistoryTimedPageSize = 100;

const dayMs = 24 * 60 * 60 * 1000;

export function clampMatchHistoryLoadCount(count: number): number {
  return Math.min(matchHistoryMaxLoadCount, Math.max(10, Math.trunc(count) || matchHistoryDefaultLoadCount));
}

export function matchTimeMs(match: Pick<RecentMatch, "startedAt">): number {
  return match.startedAt < 10_000_000_000 ? match.startedAt * 1000 : match.startedAt;
}

export function isTimedMatchHistoryRange(options?: MatchHistoryLoadOptions): boolean {
  if (!options?.timeRange || options.timeRange === "all") return false;
  if (options.timeRange === "custom") return Boolean(options.customStart);
  return true;
}

export function matchHistoryTimeRangeCutoffMs(
  options?: MatchHistoryLoadOptions,
  now = Date.now(),
): number | undefined {
  switch (options?.timeRange) {
    case "24h":
      return now - dayMs;
    case "3d":
      return now - 3 * dayMs;
    case "7d":
      return now - 7 * dayMs;
    case "30d":
      return now - 30 * dayMs;
    case "custom":
      return options.customStart ? new Date(`${options.customStart}T00:00:00`).getTime() : undefined;
    default:
      return undefined;
  }
}

export function matchHistoryTimeRangeKey(options: MatchHistoryLoadOptions): string {
  if (!isTimedMatchHistoryRange(options)) return "";
  return `${options.timeRange ?? "all"}:${options.customStart ?? ""}:${options.customEnd ?? ""}`;
}
