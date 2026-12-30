import type { QueueCategory, RecentMatch } from "@leaguerift/game-bridge";
import { hasPositiveAugmentIds, mapName, matchDate, queueName } from "../../game-data";
import { classifyQueue } from "../../queue-metadata";

type MatchDisplayContext = {
  queueId?: number;
  queueName?: string;
  queueDescription?: string;
  queueCategory?: QueueCategory | string;
  gameType?: string;
  gameTypeConfigId?: number;
  mapId?: number;
  gameMode?: string;
  gameModeMutators?: readonly string[] | null;
  augmentIds?: readonly unknown[];
  arenaTeams?: readonly { players?: readonly unknown[] }[];
};

const entertainmentQueueIds = new Set([
  900,
  1010,
  1020,
  1300,
  1400,
  1700,
  1710,
  1810,
  1820,
  1830,
  1840,
  1900,
  2400,
]);

const entertainmentMapIds = new Set([12, 21, 30, 33]);
const entertainmentGameModes = new Set([
  "ARAM",
  "ARURF",
  "CHERRY",
  "KIWI",
  "NEXUSBLITZ",
  "ONEFORALL",
  "STRAWBERRY",
  "ULTBOOK",
  "URF",
]);

function normalizedGameMode(context: MatchDisplayContext): string {
  return (context.gameMode ?? "").toUpperCase();
}

function normalizedCategory(context: MatchDisplayContext): string {
  const queueId = context.queueId ?? 0;
  if (context.queueCategory) return String(context.queueCategory).toLowerCase();
  return classifyQueue({
    queueId,
    mapId: context.mapId,
    name: context.queueName,
    description: context.queueDescription,
    gameMode: context.gameMode,
    gameType: context.gameType,
    gameTypeConfigId: context.gameTypeConfigId,
  });
}

export function isHextechAramContext(
  context: MatchDisplayContext,
  hasAugments = hasPositiveAugmentIds(context.augmentIds),
): boolean {
  const mode = normalizedGameMode(context);
  return context.queueId === 2400
    || mode === "KIWI"
    || ((context.mapId === 12 || mode === "ARAM") && hasAugments);
}

export function isArenaContext(context: MatchDisplayContext): boolean {
  const mode = normalizedGameMode(context);
  const text = [
    context.queueName,
    context.queueDescription,
  ].filter(Boolean).join(" ").toLowerCase();
  return normalizedCategory(context) === "arena"
    || [1700, 1710].includes(context.queueId ?? 0)
    || context.mapId === 30
    || mode === "CHERRY"
    || text.includes("arena")
    || text.includes("斗魂");
}

export function isArena3x6Context(context: MatchDisplayContext): boolean {
  if (!isArenaContext(context)) return false;
  const mutatorText = (context.gameModeMutators ?? []).join(" ").toUpperCase();
  return context.queueId === 1710
    || /3\s*X\s*6/.test(mutatorText)
    || /3\s*V\s*3\s*V\s*3\s*V\s*3\s*V\s*3\s*V\s*3/.test(mutatorText)
    || context.arenaTeams?.some((team) => (team.players?.length ?? 0) >= 3) === true;
}

export function isEntertainmentMatchContext(context: MatchDisplayContext): boolean {
  const category = normalizedCategory(context);
  const mode = normalizedGameMode(context);
  return category === "entertainment"
    || category === "arena"
    || category === "aram"
    || isHextechAramContext(context)
    || entertainmentQueueIds.has(context.queueId ?? 0)
    || (context.mapId !== undefined && entertainmentMapIds.has(context.mapId))
    || entertainmentGameModes.has(mode);
}

export function shouldShowCreepScoreContext(context: MatchDisplayContext): boolean {
  return !isEntertainmentMatchContext(context);
}

export function percentageValue(value: number): number {
  const normalized = Math.abs(value) <= 1 ? value * 100 : value;
  return Math.round(normalized);
}

export function matchModeDisplayName(match: RecentMatch): string {
  if (isArenaContext(match)) return isArena3x6Context(match) ? "斗魂竞技场 3x6" : "斗魂竞技场";
  if (isHextechAramContext(match)) return "海克斯大乱斗";
  return queueName(match);
}

export function matchMapDisplayName(match: Pick<RecentMatch, "mapId">): string {
  return mapName(match.mapId);
}

export function matchEndedAgoLabel(match: Pick<RecentMatch, "startedAt" | "durationSeconds">, now = Date.now()): string {
  const endedAt = matchDate(match.startedAt).getTime() + Math.max(0, match.durationSeconds) * 1000;
  const diffMs = Math.max(0, now - endedAt);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diffMs < minute) return "刚刚";
  if (diffMs < hour) return `${Math.floor(diffMs / minute)} 分钟前`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)} 小时前`;
  if (diffMs < 30 * day) return `${Math.floor(diffMs / day)} 天前`;
  if (diffMs < 365 * day) return `${Math.floor(diffMs / (30 * day))} 个月前`;
  return `${Math.floor(diffMs / (365 * day))} 年前`;
}
