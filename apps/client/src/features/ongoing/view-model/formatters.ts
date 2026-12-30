import type { GameDataRefVM } from "../../game-data/display/gameDataDisplay.types";
import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameRecentMatch,
  CurrentGameSnapshot,
  CurrentGameTeam,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { championName } from "../../../game-data";
import {
  getChampionIcon,
  getLaneIcon,
} from "../../../shared/assets/lolAssetResolver";
import {
  lanePositionText,
  resolveCurrentPosition,
  type LanePosition,
} from "../resolveCurrentPosition";
import type { AkariScoreVM } from "../playerCardTags";
import type {
  CurrentQueueWinRateVM,
  IconVM,
  PlayerTagType,
  PlayerTagVM,
  RankVM,
  ScoreTone,
} from "./types";

type RankedEntry = NonNullable<CurrentGamePlayer["ranked"]>[number];

/** 缺少分路信息时按队伍顺位回退的标准位置序列 */
export const teamOrderFallback: LanePosition[] = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

/** 默认展示的近期战绩条数上限 */
export const defaultMatchHistoryVisibleCount = 50;

/** 按位置排序时的标准权重表 */
export const positionOrder: Record<LanePosition, number> = {
  TOP: 1,
  JUNGLE: 2,
  MIDDLE: 3,
  BOTTOM: 4,
  UTILITY: 5,
  UNKNOWN: 99,
};

/** 向下截断保留指定小数位 */
export function floorFixed(value: number, digits: number): string {
  const scale = 10 ** digits;
  return (Math.trunc(value * scale) / scale).toFixed(digits);
}

/** 格式化伤害、经济等大额数值为紧凑文本 */
export function compactMetric(value: number, suffix = ""): string {
  if (!Number.isFinite(value)) return "--";
  if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}k${suffix}`;
  return `${Math.round(value)}${suffix}`;
}

/** 将 0-1 比例转换为整数百分比文本 */
export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** 计算非空数值数组的算术平均值 */
export function average(values: number[]): number | undefined {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;
}

function tierLabel(tier: string): string {
  const labels: Record<string, string> = {
    IRON: "黑铁",
    BRONZE: "青铜",
    SILVER: "白银",
    GOLD: "黄金",
    PLATINUM: "铂金",
    EMERALD: "翡翠",
    DIAMOND: "钻石",
    MASTER: "大师",
    GRANDMASTER: "宗师",
    CHALLENGER: "王者",
  };
  return labels[tier.toUpperCase()] ?? tier;
}

function rankLabel(queueType: string): string {
  if (queueType === "RANKED_SOLO_5x5") return "单双";
  if (queueType === "RANKED_FLEX_SR") return "灵活";
  return queueType.replace(/^RANKED_/, "");
}

/** 构造单个排位队列的段位展示视图 */
export function buildRankVM(entry: RankedEntry | undefined, queueType: string): RankVM | null {
  if (!entry) return null;
  const division = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(entry.tier.toUpperCase())
    ? ""
    : entry.division;
  const games = typeof entry.losses === "number" ? entry.wins + entry.losses : 0;
  return {
    queueType,
    tier: entry.tier,
    division,
    leaguePoints: entry.leaguePoints,
    wins: entry.wins,
    losses: entry.losses ?? undefined,
    winRate: games ? entry.wins / games : undefined,
    label: rankLabel(queueType),
    text: `${tierLabel(entry.tier)}${division ? ` ${division}` : ""} ${entry.leaguePoints}LP`,
  };
}

/** 生成玩家展示名称（含 #tagLine） */
export function displayName(player: CurrentGamePlayer): string {
  if (!player.gameName || player.gameName === "未知玩家") {
    return player.puuid?.startsWith("unknown-") ? "未知玩家" : player.puuid.slice(0, 8);
  }
  return player.tagLine ? `${player.gameName} #${player.tagLine}` : player.gameName;
}

/** 生成召唤师等级或楼层编号兜底文本 */
export function floorText(player: CurrentGamePlayer): string {
  if (typeof player.summonerLevel === "number") return String(player.summonerLevel);
  if (player.participantId === undefined) return "-";
  const floor = player.participantId >= 0 && player.participantId <= 4
    ? player.participantId + 1
    : player.participantId;
  return String(floor);
}

/** 生成选人阶段楼层文案 */
export function draftFloorText(participantId?: number): string | undefined {
  if (participantId === undefined) return undefined;
  const floor = participantId >= 0 && participantId <= 4 ? participantId + 1 : participantId;
  return `第 ${floor} 楼`;
}

/** 按综合评分映射展示色调档位 */
export function scoreTone(score: number, stats?: CurrentGamePlayerStats): ScoreTone {
  if (!stats) return "unknown";
  if (score >= 26) return "hot";
  if (score >= 22) return "good";
  if (score >= 16) return "steady";
  return "cold";
}

/** 计算 LeagueRift 玩家近期战绩综合评分 */
export function calcLeagueRiftScore(stats?: CurrentGamePlayerStats): number {
  if (!stats) return 0;
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const kdaScore = Math.sqrt(Math.max(0, stats.averageKda)) * 3;
  const winRateScore = (stats.winRate - 0.5) * 14;
  const damageScore = clamp(stats.averageDamage / 26_000, 0, 1.2) * 8;
  const goldScore = clamp(stats.averageGold / 14_000, 0, 1.1) * 4;
  const csScore = clamp(stats.averageCs / 220, 0, 1.1) * 4;
  const sampleScore = clamp(stats.games / 20, 0.25, 1) * 2;
  return Math.max(0, Math.round((kdaScore + winRateScore + damageScore + goldScore + csScore + sampleScore) * 10) / 10);
}

/** 构造与评分标签系统兼容的分数摘要 */
export function buildAkariScore(score: number, stats?: CurrentGamePlayerStats): AkariScoreVM | null {
  if (!stats) return null;
  return {
    total: score,
    outstanding: score >= 22,
    extraordinary: score >= 26,
  };
}

function resultStreak(stats: CurrentGamePlayerStats | undefined, target: boolean): number {
  if (!stats) return 0;
  let streak = 0;
  for (const match of stats.recent) {
    if (match.win !== target) break;
    streak += 1;
  }
  return streak;
}

/** 构造标准化玩家标签对象 */
export function playerTag(
  id: string,
  label: string,
  type: PlayerTagType,
  priority: number,
  level: PlayerTagVM["level"] = "normal",
  title?: string,
): PlayerTagVM {
  return { id, label, type, priority, level, title };
}

/** 构造当前队列胜率展示对象 */
export function currentQueueWinRate(stats?: CurrentGamePlayerStats): CurrentQueueWinRateVM | null {
  if (!stats) return null;
  return {
    wins: stats.wins,
    losses: stats.losses,
    total: stats.games,
    winRate: stats.winRate,
    text: `${percent(stats.winRate)} (${stats.games})`,
  };
}

function iconForChampion(championId: number, championNames?: ReadonlyMap<number, string>): IconVM {
  return {
    id: championId,
    name: championName(championId, championNames),
    url: getChampionIcon(championId),
  };
}

function iconForLane(position: LanePosition): IconVM {
  return {
    id: position,
    name: lanePositionText(position),
    url: getLaneIcon(position),
  };
}

/** 提取召唤师技能图标引用列表 */
export function spellIcons(spellIds: readonly number[]): GameDataRefVM[] {
  return spellIds.slice(0, 2).filter((id) => id > 0).map((id) => ({ id }));
}

function uniquePositiveIds(ids: Array<number | undefined>): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const id of ids) {
    if (typeof id !== "number" || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/** 提取本局实时符文图标引用列表 */
export function perkIcons(player: CurrentGamePlayer): GameDataRefVM[] {
  // 当前辅助配置必须来自本局实时选择，绝不能沿用上一场
  // 对局的符文页（可能属于不同英雄或模式）。
  const extras = player as CurrentGamePlayer & { perkIds?: number[]; primaryStyleId?: number; subStyleId?: number };
  return uniquePositiveIds([extras.perkIds?.[0] ?? extras.primaryStyleId, extras.subStyleId]).map((id) => ({ id }));
}

/** 从近期对局中去重提取最多 7 个使用过的英雄图标 */
export function uniqueRecentChampionIcons(
  matches: CurrentGameRecentMatch[],
  championNames?: ReadonlyMap<number, string>,
): IconVM[] {
  const seen = new Set<number>();
  const champions: IconVM[] = [];
  for (const match of matches) {
    if (!match.championId || seen.has(match.championId)) continue;
    seen.add(match.championId);
    champions.push(iconForChampion(match.championId, championNames));
    if (champions.length >= 7) break;
  }
  return champions;
}

/** 提取近期最常使用的前 4 个核心英雄图标 */
export function importantChampionIcons(
  stats: CurrentGamePlayerStats | undefined,
  championNames?: ReadonlyMap<number, string>,
): IconVM[] {
  return (stats?.champions ?? [])
    .slice(0, 4)
    .map((entry) => iconForChampion(entry.championId, championNames));
}

/** 提取最近 5 场的分路图标序列 */
export function recentLaneIcons(matches: CurrentGameRecentMatch[]): IconVM[] {
  return matches.slice(0, 5).map((match, index) => {
    const extra = match as CurrentGameRecentMatch & {
      individualPosition?: string;
      position?: string;
      spellIds?: number[];
    };
    const position = resolveCurrentPosition({
      teamPosition: match.teamPosition,
      individualPosition: extra.individualPosition,
      position: extra.position,
      spells: extra.spellIds,
    });
    return {
      ...iconForLane(position),
      id: `${match.gameId}-${index}-${position}`,
    };
  });
}

/** 将当前对局内嵌近期战绩转为打野分析所需的标准 RecentMatch 结构 */
export function toRecentMatchSummary(match: CurrentGameRecentMatch, snapshot: CurrentGameSnapshot): RecentMatch {
  return {
    gameId: match.gameId,
    historySource: match.historySource,
    queueId: match.queueId,
    mapId: match.mapId ?? snapshot.mapId ?? 11,
    gameMode: match.gameMode ?? snapshot.gameMode ?? "CLASSIC",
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
    visionScore: match.visionScore ?? 0,
    spellIds: match.spellIds ?? [],
    perkIds: match.perkIds ?? [],
    augmentIds: [],
    primaryStyleId: match.primaryStyleId ?? 0,
    subStyleId: match.subStyleId ?? 0,
    killParticipation: 0,
    damageShare: 0,
    allyChampionIds: [],
    enemyChampionIds: [],
    allyRoster: [],
    enemyRoster: [],
    durationSeconds: 0,
    startedAt: match.startedAt,
  };
}

/** 按优先级生成单名玩家的状态与表现标签列表 */
export function buildTags(
  player: CurrentGamePlayer,
  position: LanePosition,
  stats: CurrentGamePlayerStats | undefined,
  score: number,
): PlayerTagVM[] {
  const winningStreak = resultStreak(stats, true);
  const losingStreak = resultStreak(stats, false);
  const tags: PlayerTagVM[] = [];

  if (player.isCurrentUser) tags.push(playerTag("self", "自己", "self", 100));
  if (player.isFriend) tags.push(playerTag("friend", "好友", "info", 92));
  if (player.premadeGroupId) tags.push(playerTag("premade", `小队 ${player.premadeGroupId}`, "premade", 90));
  if (position !== "UNKNOWN") tags.push(playerTag("lane", lanePositionText(position), "lane", 48));

  if (!stats) {
    if (player.summaryStatus === "queued") {
      tags.push(playerTag("summary-queued", "战绩排队中", "info", 70, "normal", "正在等待战绩摘要请求槽位"));
    } else if (player.summaryLoading) {
      tags.push(playerTag("summary-loading", "战绩加载中", "info", 70, "normal", "正在预取该玩家近期战绩摘要"));
    } else if (player.summaryStatus === "empty") {
      tags.push(playerTag("summary-empty", "暂无战绩", "warning", 70, "warning", "该玩家近期没有可返回的战绩摘要"));
    } else if (player.summaryError) {
      tags.push(playerTag("summary-error", "战绩失败", "warning", 70, "warning", player.summaryError));
    } else {
      tags.push(playerTag("missing", "战绩未返回", "warning", 70, "warning", "客户端或接口暂时没有返回该玩家近期战绩"));
    }
  } else {
    if (score >= 26 && stats.games >= 8) {
      tags.push(playerTag("score-hot", "状态爆炸", "hero", 96, "success"));
    } else if (score >= 22 && stats.games >= 5) {
      tags.push(playerTag("score-good", "表现优秀", "success", 88, "success"));
    }
    if (winningStreak >= 3) tags.push(playerTag("win-streak", `${winningStreak} 连胜`, "success", 86, "success"));
    if (losingStreak >= 3) tags.push(playerTag("lose-streak", `${losingStreak} 连败`, "warning", 86, "danger"));
    if (stats.winRate >= 0.65 && stats.games >= 8) tags.push(playerTag("high-win", "近期高胜率", "winrate", 76, "success"));
    if (stats.winRate <= 0.4 && stats.games >= 8) tags.push(playerTag("low-win", "近期低胜率", "warning", 74, "warning"));
    if (stats.averageKda >= 4 && stats.games >= 5) tags.push(playerTag("high-kda", "高 KDA", "success", 68, "success"));
    if (stats.averageDamage >= 25_000 && stats.games >= 5) tags.push(playerTag("high-damage", "高伤害", "hero", 64));
    if (stats.games < 5) tags.push(playerTag("low-sample", "样本较少", "warning", 52, "warning"));
  }

  return tags.sort((left, right) => right.priority - left.priority);
}

/** 解析队伍标准数值编号（100 蓝队 / 200 红队） */
export function teamIdFrom(team: CurrentGameTeam, index: number): 100 | 200 {
  const parsed = Number(team.id);
  if (parsed === 200) return 200;
  if (parsed === 100) return 100;
  return index === 1 ? 200 : 100;
}

/** 解析队伍展示阵营（blue / red） */
export function sideFrom(team: CurrentGameTeam, index: number): "blue" | "red" {
  const side = team.side.toLowerCase();
  if (side.includes("red") || side.includes("enemy")) return "red";
  if (side.includes("blue") || side.includes("ally")) return "blue";
  return teamIdFrom(team, index) === 200 ? "red" : "blue";
}
