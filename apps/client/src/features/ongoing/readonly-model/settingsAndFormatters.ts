import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameRecentMatch,
  CurrentGameTeam,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { matchDate } from "../../../game-data";
import {
  defaultPlayerCardTagSettings,
  normalizePlayerCardTagSettings,
  type PlayerCardTagSettings,
} from "../playerCardTags";
import type { ChampionUsageMode } from "../playerChampionUsage";

export { ongoingMatchCountOptions as matchCountOptions } from "../ongoingSettings";

/** 实时对局玩家列表排序方式 */
export type PlayerOrderBy = "default" | "position" | "premade-team" | "leaguerift-score" | "win-rate" | "kda";

/** 实时对局卡片可选展示指标键 */
export type OngoingMetricKey = "winRate" | "kda" | "score" | "damage" | "gold" | "cs" | "games";

/** 洞察标签视觉语义色调 */
export type InsightTone = "info" | "success" | "warning" | "danger" | "special";

/** 综合评分档位色调 */
export type ScoreTone = "unknown" | "cold" | "steady" | "good" | "hot";

/** 玩家或队伍洞察标签条目 */
export type InsightTag = {
  id: string;
  label: string;
  tone: InsightTone;
  priority: number;
  title?: string;
};

/** 实时对局界面展示偏好配置 */
export type OngoingDisplaySettings = {
  orderBy?: PlayerOrderBy;
  visibleMetrics: OngoingMetricKey[];
  showTags: boolean;
  showChampionPool: boolean;
  championUsageMode: ChampionUsageMode;
  playerCardTags: PlayerCardTagSettings;
  showMatchHistoryItemBorder: boolean;
  jungleDisplay?: "junglers" | "all" | "none";
};

/** 可选排序下拉项 */
export const playerOrderOptions: Array<{ id: PlayerOrderBy; label: string }> = [
  { id: "default", label: "楼层顺序" },
  { id: "position", label: "分路排序" },
  { id: "premade-team", label: "开黑分组" },
  { id: "leaguerift-score", label: "评分最高" },
  { id: "win-rate", label: "胜率最高" },
  { id: "kda", label: "KDA 最高" },
];

const ongoingDisplaySettingsKey = "leaguerift:ongoing-display-settings";
const defaultVisibleMetrics: OngoingMetricKey[] = ["winRate", "kda", "score", "damage"];

/** 可选展示指标配置列表 */
export const metricOptions: Array<{ id: OngoingMetricKey; label: string }> = [
  { id: "winRate", label: "胜率" },
  { id: "kda", label: "KDA" },
  { id: "score", label: "评分" },
  { id: "damage", label: "伤害" },
  { id: "gold", label: "经济" },
  { id: "cs", label: "补刀" },
  { id: "games", label: "样本" },
];

/** 默认实时对局展示配置 */
export const defaultDisplaySettings: OngoingDisplaySettings = {
  orderBy: "default",
  visibleMetrics: defaultVisibleMetrics,
  showTags: true,
  showChampionPool: true,
  championUsageMode: "recent",
  playerCardTags: defaultPlayerCardTagSettings,
  showMatchHistoryItemBorder: false,
  jungleDisplay: "junglers",
};

/** 分路筛选器选项 */
export const laneOptions = [
  { id: "ALL", label: "全部分路" },
  { id: "TOP", label: "上路" },
  { id: "JUNGLE", label: "打野" },
  { id: "MIDDLE", label: "中路" },
  { id: "BOTTOM", label: "下路" },
  { id: "UTILITY", label: "辅助" },
] as const;

/** 分路筛选器值类型 */
export type LaneFilter = typeof laneOptions[number]["id"];

/** 客户端阶段中文展示映射 */
export const phaseLabels: Record<string, string> = {
  ready: "等待客户端",
  lobby: "房间",
  matchmaking: "匹配中",
  "ready-check": "接受对局",
  "champ-select": "英雄选择",
  "game-start": "游戏加载中",
  "in-game": "游戏加载/进行中",
  "end-of-game": "结算",
};

function normalizeMetrics(value: unknown): OngoingMetricKey[] {
  if (!Array.isArray(value)) return defaultVisibleMetrics;
  const available = new Set(metricOptions.map((option) => option.id));
  const metrics = value.filter((item): item is OngoingMetricKey =>
    typeof item === "string" && available.has(item as OngoingMetricKey),
  );
  return metrics.length ? metrics : defaultVisibleMetrics;
}

function normalizeChampionUsageMode(value: unknown): ChampionUsageMode {
  return value === "none" || value === "mastery" || value === "recent" ? value : defaultDisplaySettings.championUsageMode;
}

/** 校验并回退玩家排序配置 */
export function normalizePlayerOrderBy(value: unknown): PlayerOrderBy {
  return playerOrderOptions.some((option) => option.id === value) ? value as PlayerOrderBy : "default";
}

/** 从本地存储加载实时对局展示配置 */
export function loadDisplaySettings(): OngoingDisplaySettings {
  if (typeof window === "undefined") return defaultDisplaySettings;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ongoingDisplaySettingsKey) ?? "{}") as Partial<OngoingDisplaySettings>;
    return {
      orderBy: normalizePlayerOrderBy(parsed.orderBy),
      visibleMetrics: normalizeMetrics(parsed.visibleMetrics),
      showTags: parsed.showTags ?? defaultDisplaySettings.showTags,
      showChampionPool: parsed.showChampionPool ?? defaultDisplaySettings.showChampionPool,
      championUsageMode: normalizeChampionUsageMode(parsed.championUsageMode),
      playerCardTags: normalizePlayerCardTagSettings(parsed.playerCardTags),
      showMatchHistoryItemBorder: parsed.showMatchHistoryItemBorder ?? defaultDisplaySettings.showMatchHistoryItemBorder,
      jungleDisplay: parsed.jungleDisplay === "all" || parsed.jungleDisplay === "none" ? parsed.jungleDisplay : "junglers",
    };
  } catch {
    return defaultDisplaySettings;
  }
}

/** 持久化保存实时对局展示配置 */
export function saveDisplaySettings(settings: OngoingDisplaySettings) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ongoingDisplaySettingsKey, JSON.stringify(settings));
}

/** 向下截断保留指定小数位 */
export function floorFixed(value: number, digits: number) {
  const scale = 10 ** digits;
  return (Math.trunc(value * scale) / scale).toFixed(digits);
}

/** 计算非空数值数组均值 */
export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;
}

/** 将 0-1 比例格式化为整数百分比 */
export function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/** 安全格式化可选数值为固定小数位文本 */
export function numberText(value?: number, digits = 1) {
  return value === undefined || Number.isNaN(value) ? "--" : floorFixed(value, digits);
}

/** 格式化玩家平均 KDA 文案 */
export function kdaText(stats?: CurrentGamePlayerStats) {
  return stats ? floorFixed(stats.averageKda, 2) : "无";
}

/** 将排位队列枚举转为中文简称 */
export function rankQueueLabel(queue: string) {
  if (queue === "RANKED_SOLO_5x5") return "单双";
  if (queue === "RANKED_FLEX_SR") return "灵活";
  return queue.replace(/^RANKED_/, "");
}

function tierLabel(tier: string) {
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

/** 格式化单条段位记录文本 */
export function rankText(entry?: NonNullable<CurrentGamePlayer["ranked"]>[number]) {
  if (!entry) return "无";
  const division = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(entry.tier.toUpperCase()) ? "" : ` ${entry.division}`;
  return `${tierLabel(entry.tier)}${division} ${entry.leaguePoints}LP`;
}

/** 查找玩家指定排位队列的段位记录 */
export function playerRank(player: CurrentGamePlayer, queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR") {
  return player.ranked?.find((entry) => entry.queue === queue);
}

/** 格式化召唤师 Riot ID 展示文本 */
export function riotIdText(player: CurrentGamePlayer) {
  if (!player.gameName || player.gameName === "未知玩家") {
    return player.puuid?.startsWith("unknown-") ? "未知玩家" : player.puuid.slice(0, 8);
  }
  return player.tagLine ? `${player.gameName} #${player.tagLine}` : player.gameName;
}

/** 生成选人楼层文案 */
export function floorText(participantId?: number) {
  if (participantId === undefined) return undefined;
  const floor = participantId >= 0 && participantId <= 4 ? participantId + 1 : participantId;
  return `${floor} 楼`;
}

/** 格式化近期单场 K/D/A 文本 */
export function recentKda(match: CurrentGameRecentMatch) {
  return `${match.kills} / ${match.deaths} / ${match.assists}`;
}

/** 将当前对局内嵌近期战绩转换为通用 RecentMatch 结构 */
export function toRecentMatchSummary(match: CurrentGameRecentMatch): RecentMatch {
  return {
    gameId: match.gameId,
    queueId: match.queueId,
    mapId: 11,
    gameMode: "CLASSIC",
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
    durationSeconds: match.durationSeconds ?? 0,
    startedAt: match.startedAt,
  };
}

/** 将分路字符串标准化为筛选器枚举 */
export function normalizeLane(position?: string): LaneFilter | "" {
  switch ((position ?? "").toUpperCase()) {
    case "TOP":
      return "TOP";
    case "JUNGLE":
      return "JUNGLE";
    case "MIDDLE":
    case "MID":
      return "MIDDLE";
    case "BOTTOM":
    case "BOT":
    case "DUO_CARRY":
      return "BOTTOM";
    case "UTILITY":
    case "SUPPORT":
    case "DUO_SUPPORT":
      return "UTILITY";
    default:
      return "";
  }
}

/** 将分路映射为单字简称 */
export function laneShort(position?: string) {
  switch (normalizeLane(position)) {
    case "TOP":
      return "上";
    case "JUNGLE":
      return "野";
    case "MIDDLE":
      return "中";
    case "BOTTOM":
      return "下";
    case "UTILITY":
      return "辅";
    default:
      return "—";
  }
}

/** 将时间戳格式化为 MM-DD HH:mm 短日期文本 */
export function shortDate(timestamp: number) {
  const date = matchDate(timestamp);
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** 从近期战绩列表中提取去重后的英雄 ID 序列 */
export function uniqueChampionIds(matches: CurrentGameRecentMatch[]) {
  const seen = new Set<number>();
  const ids: number[] = [];
  for (const match of matches) {
    if (!match.championId || seen.has(match.championId)) continue;
    seen.add(match.championId);
    ids.push(match.championId);
  }
  return ids;
}

/** 构造标准化洞察标签 */
export function playerTag(
  id: string,
  label: string,
  tone: InsightTone,
  priority: number,
  title?: string,
): InsightTag {
  return { id, label, tone, priority, title };
}

/** 判定队伍展示色调（蓝队/红队/中性） */
export function teamTone(team: CurrentGameTeam, index: number): "blue" | "red" | "neutral" {
  const side = team.side.toLowerCase();
  if (side.includes("red") || side.includes("enemy")) return "red";
  if (side.includes("blue") || side.includes("ally")) return "blue";
  if (index === 0) return "blue";
  if (index === 1) return "red";
  return "neutral";
}

/** 解析队伍中文展示名称 */
export function teamDisplayName(team: CurrentGameTeam, tone: "blue" | "red" | "neutral") {
  if (team.side.toLowerCase() === "lobby") return team.name || "房间";
  return tone === "red" ? "红队" : tone === "blue" ? "蓝队" : team.name || "队伍";
}

/** 将实时对局玩家对象转为打开个人战绩页所需的参战者引用 */
export function toRosterPlayer(player: CurrentGamePlayer): MatchRosterPlayer {
  return {
    puuid: player.puuid,
    platformId: player.platformId,
    region: player.region,
    gameName: player.gameName,
    tagLine: player.tagLine,
    profileIconId: player.profileIconId,
    championId: player.championId ?? 0,
    teamPosition: player.position,
  };
}

/** 判断玩家是否具备有效 PUUID 可打开个人战绩抽屉 */
export function canOpenPlayer(player: CurrentGamePlayer) {
  return Boolean(player.puuid && !player.puuid.startsWith("unknown-"));
}

/** 规范化解析队伍标准编号（100 或 200） */
export function ongoingTeamId(teamId?: string | number): 100 | 200 | undefined {
  const parsed = Number(teamId);
  return parsed === 100 || parsed === 200 ? parsed : undefined;
}
