import type { MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { isSummonersRiftPositionContext, normalizeMatchPosition, resolveMatchPosition } from "../../shared/match/position/MatchPositionResolver";

export type PlayerHistoryOpenContext = { championId?: number; position?: string };
export type PlayerHistoryOpener = (player: MatchRosterPlayer, context?: PlayerHistoryOpenContext) => void;

export function normalizePlayerHistoryOpenContext(context?: PlayerHistoryOpenContext): PlayerHistoryOpenContext {
  const position = normalizeMatchPosition(context?.position);
  return {
    ...(context?.championId && Number.isInteger(context.championId) && context.championId > 0 ? { championId: context.championId } : {}),
    ...(position !== "UNKNOWN" ? { position } : {}),
  };
}

/** 此处复用与战绩行相同的分路解析器来确定位置。 */
export function filterPlayerHistoryMatches(matches: RecentMatch[], context?: PlayerHistoryOpenContext): RecentMatch[] {
  const filter = normalizePlayerHistoryOpenContext(context);
  return matches.filter((match) => (!filter.championId || match.championId === filter.championId)
    && (!filter.position || (isSummonersRiftPositionContext(match)
      && resolveMatchPosition(match, undefined, match).position === filter.position)));
}
