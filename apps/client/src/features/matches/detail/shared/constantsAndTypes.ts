import type { JungleAnalysisState } from "../../jungleAnalysisService";

// 单局详情共享类型与标签、配色、总览列宽常量定义。
export type Json = Record<string, unknown>;
export type DetailPlayer = Json & { identity: Json; stats: Json };
export type DetailTab = "overview" | "stats" | "runes" | "events" | "build" | "chart" | "ai-review";
export type TimelineViewMode = "diff-line-chart" | "stats-line";
export type { ChartMetric } from "../matchTimelineMetrics";
export type OverviewColumnName = "augments" | "kda" | "damage" | "cs" | "gold" | "items";
export type OverviewMode = "DEFAULT" | "KIWI" | "CHERRY";
export type OverviewColumn = {
  name: OverviewColumnName;
  width: string;
};
export type JungleRequest = import("../../jungleAnalysisRuntime").JungleRequest;
export type JungleRequestHandler = (request?: JungleRequest) => void;
export type JungleSampleResolver = (puuid?: string) => JungleAnalysisState;
export type DetailTeamGroup = {
  teamIdentifier: string;
  teamId?: number;
  playerSubteamId?: number;
  subteamPlacement?: number;
  label: string;
  isCherrySubteam: boolean;
  participants: DetailPlayer[];
};

export const tabs: Array<[DetailTab, string]> = [
  ["overview", "总览"],
  ["stats", "详尽表格"],
  ["runes", "符文"],
  ["events", "事件"],
  ["build", "构建"],
  ["chart", "时间线"],
  ["ai-review", "AI 复盘"],
];

export const statRows: Array<[string, string]> = [
  ["kills", "击杀"], ["deaths", "死亡"], ["assists", "助攻"],
  ["doubleKills", "双杀"], ["tripleKills", "三杀"], ["quadraKills", "四杀"],
  ["pentaKills", "五杀"], ["killingSprees", "连杀"], ["largestKillingSpree", "最大连杀"],
  ["largestMultiKill", "最大多杀"], ["longestTimeSpentLiving", "最长存活时间"],
  ["largestCriticalStrike", "最大暴击伤害"], ["totalDamageDealtToChampions", "对英雄总伤害"],
  ["physicalDamageDealtToChampions", "对英雄物理伤害"], ["magicDamageDealtToChampions", "对英雄魔法伤害"],
  ["trueDamageDealtToChampions", "对英雄真实伤害"], ["damageDealtToObjectives", "对战略点伤害"],
  ["damageDealtToTurrets", "对防御塔伤害"], ["totalDamageTaken", "承受总伤害"],
  ["damageSelfMitigated", "自我缓和伤害"], ["timeCCingOthers", "控制他人时长"],
  ["totalHeal", "治疗量"], ["goldEarned", "金币"], ["totalMinionsKilled", "补刀"],
  ["visionScore", "视野得分"], ["wardsPlaced", "放置守卫"], ["wardsKilled", "排除守卫"],
];

export const damageStatKeys = new Set([
  "largestCriticalStrike",
  "totalDamageDealtToChampions",
  "physicalDamageDealtToChampions",
  "magicDamageDealtToChampions",
  "trueDamageDealtToChampions",
  "damageDealtToObjectives",
  "damageDealtToTurrets",
  "totalDamageTaken",
  "damageSelfMitigated",
]);

export const eventLabels: Record<string, string> = {
  CHAMPION_KILL: "英雄击杀",
  CHAMPION_SPECIAL_KILL: "特殊击杀",
  BUILDING_KILL: "摧毁建筑",
  TURRET_PLATE_DESTROYED: "防御塔镀层",
  ELITE_MONSTER_KILL: "史诗野怪",
};

export const eventColors: Record<string, string> = {
  CHAMPION_KILL: "#ef6b83",
  CHAMPION_SPECIAL_KILL: "#c881ff",
  BUILDING_KILL: "#f0b55d",
  TURRET_PLATE_DESTROYED: "#ffd76a",
  ELITE_MONSTER_KILL: "#55c9ad",
};

export const laneLabels: Record<string, string> = {
  TOP_LANE: "上路",
  MID_LANE: "中路",
  BOT_LANE: "下路",
};

export const buildingLabels: Record<string, string> = {
  TOWER_BUILDING: "防御塔",
  INHIBITOR_BUILDING: "召唤水晶",
};

export const towerLabels: Record<string, string> = {
  OUTER_TURRET: "外塔",
  INNER_TURRET: "二塔",
  BASE_TURRET: "高地塔",
  NEXUS_TURRET: "门牙塔",
};

export const monsterLabels: Record<string, string> = {
  BARON_NASHOR: "纳什男爵",
  RIFTHERALD: "峡谷先锋",
  HORDE: "虚空巢虫",
  DRAGON: "元素亚龙",
  ELDER_DRAGON: "远古巨龙",
};

export const specialKillLabels: Record<string, string> = {
  KILL_FIRST_BLOOD: "第一滴血",
  KILL_MULTI: "连续击杀",
  KILL_ACE: "团灭",
};

export const lineColors = ["#35b7ff", "#ff5d78", "#36e6aa", "#b88cff", "#ffd35f", "#40d7ff", "#ff7fbd", "#b9e66b", "#9baaff", "#ff9a62", "#f5e56a", "#6df2df"];

export const defaultOverviewColumns: OverviewColumn[] = [
  { name: "kda", width: "104px" },
  { name: "damage", width: "128px" },
  { name: "cs", width: "72px" },
  { name: "gold", width: "72px" },
  { name: "items", width: "160px" },
];

export const kiwiOverviewColumns: OverviewColumn[] = [
  { name: "kda", width: "104px" },
  { name: "augments", width: "116px" },
  { name: "damage", width: "116px" },
  { name: "gold", width: "72px" },
  { name: "items", width: "160px" },
];

export const cherryOverviewColumns: OverviewColumn[] = [
  { name: "kda", width: "104px" },
  { name: "augments", width: "116px" },
  { name: "damage", width: "128px" },
  { name: "cs", width: "72px" },
  { name: "gold", width: "72px" },
  { name: "items", width: "160px" },
];
