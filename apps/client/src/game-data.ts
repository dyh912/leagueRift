import type { QueueCategory, RecentMatch } from "@leaguerift/game-bridge";
import { classifyQueue, fallbackQueueNames, queueMetadataService } from "./queue-metadata";
import {
  resolveChampionIcon as resolveCanonicalChampionIcon,
  resolveGameDataAssetUri as resolveCanonicalGameDataAssetUri,
  resolveItemIcon as resolveCanonicalItemIcon,
  resolveProfileIcon as resolveCanonicalProfileIcon,
  resolveRuneIcon as resolveCanonicalRuneIcon,
  resolveSpellIcon as resolveCanonicalSpellIcon,
} from "./features/game-data/gameData.assets";

const championNames: Record<number, string> = {
  1: "黑暗之女",
  7: "诡术妖姬",
  13: "符文法师",
  20: "雪原双子",
  22: "寒冰射手",
  25: "堕落天使",
  29: "瘟疫之源",
  34: "冰晶凤凰",
  39: "刀锋舞者",
  45: "邪恶小法师",
  55: "不祥之刃",
  57: "扭曲树精",
  58: "荒漠屠夫",
  61: "发条魔灵",
  64: "盲僧",
  76: "狂野女猎手",
  67: "暗夜猎手",
  80: "不屈之枪",
  81: "探险家",
  84: "离群之刺",
  86: "德玛西亚之力",
  89: "曙光女神",
  99: "光辉女郎",
  103: "九尾妖狐",
  111: "深海泰坦",
  115: "爆破鬼才",
  112: "机械先驱",
  134: "暗黑元首",
  145: "虚空之女",
  157: "疾风剑豪",
  202: "戏命师",
  203: "永猎双子",
  238: "影流之主",
  245: "时间刺客",
  254: "皮城执法官",
  360: "沙漠玫瑰",
  412: "魂锁典狱长",
  517: "解脱者",
  777: "封魔剑魂",
};

export function championName(
  championId: number,
  liveNames?: ReadonlyMap<number, string>,
): string {
  return liveNames?.get(championId) ?? championNames[championId] ?? `未知英雄 ${championId}`;
}

export function queueName(match: RecentMatch): string;
export function queueName(queueId: number, gameMode?: string, hasAugments?: boolean, mapId?: number): string;
export function queueName(
  matchOrQueueId: RecentMatch | number,
  gameMode?: string,
  hasAugments = false,
  mapId?: number,
): string {
  if (typeof matchOrQueueId === "object") {
    const match = matchOrQueueId;
    const metadata = queueMetadataService.resolveMatch(match);
    return queueDisplayName(
      match.queueId,
      match.gameMode,
      hasPositiveAugmentIds(match.augmentIds),
      match.mapId,
      metadata.name,
    );
  }
  return queueDisplayName(
    matchOrQueueId,
    gameMode,
    hasAugments,
    mapId,
    queueMetadataService.resolve(matchOrQueueId, gameMode, mapId).name,
  );
}

function queueDisplayName(
  queueId: number,
  gameMode?: string,
  hasAugments = false,
  mapId?: number,
  metadataName?: string,
): string {
  const normalizedMode = gameMode?.toUpperCase();
  if (hasAugments && (mapId === 12 || normalizedMode === "ARAM")) return "海克斯大乱斗";
  if (normalizedMode === "CHERRY" || mapId === 30) return "斗魂竞技场";
  if (normalizedMode === "URF" || normalizedMode === "ARURF") return "无限火力";
  if (normalizedMode === "ONEFORALL") return "克隆大作战";
  if (normalizedMode === "ULTBOOK") return "终极魔典";
  if (normalizedMode === "NEXUSBLITZ" || mapId === 21) return "极限闪击";
  if (normalizedMode === "STRAWBERRY") return "无尽狂潮";
  if (normalizedMode === "PRACTICETOOL") return "练习工具";
  return metadataName ?? fallbackQueueNames[queueId] ?? (queueId ? `模式 ${queueId}` : "其他模式");
}

export function positiveAugmentIds(augmentIds?: readonly unknown[]): number[] {
  return (augmentIds ?? [])
    .map((augmentId) => Number(augmentId))
    .filter((augmentId) => Number.isFinite(augmentId) && augmentId > 0);
}

export function hasPositiveAugmentIds(augmentIds?: readonly unknown[]): boolean {
  return positiveAugmentIds(augmentIds).length > 0;
}

export function queueCategory(match: RecentMatch): QueueCategory {
  return queueMetadataService.resolveMatch(match).category ?? classifyQueue({
    queueId: match.queueId,
    mapId: match.mapId,
    name: match.queueName,
    description: match.queueDescription,
    gameMode: match.gameMode,
    gameType: match.gameType,
    gameTypeConfigId: match.gameTypeConfigId,
  });
}

export function queueRanked(match: RecentMatch): boolean {
  const metadata = queueMetadataService.resolveMatch(match);
  return match.queueRanked === true
    || metadata.ranked === true
    || metadata.category === "ranked"
    || [420, 440].includes(match.queueId);
}

const mapNames: Record<number, string> = {
  1: "召唤师峡谷",
  10: "扭曲丛林",
  11: "召唤师峡谷",
  12: "嚎哭深渊",
  21: "极限闪击",
  22: "云顶之弈",
  30: "斗魂竞技场",
  33: "最终都市",
};

const positionNames: Record<string, string> = {
  TOP: "上路",
  JUNGLE: "打野",
  MIDDLE: "中路",
  MID: "中路",
  BOTTOM: "下路",
  BOT: "下路",
  DUO_CARRY: "下路",
  UTILITY: "辅助",
  SUPPORT: "辅助",
  DUO_SUPPORT: "辅助",
};

export function mapName(mapId: number): string {
  return mapNames[mapId] ?? (mapId ? `地图 ${mapId}` : "未知地图");
}

export function positionName(position: string): string {
  return positionNames[position.toUpperCase()] ?? "";
}

const positionIconNames: Record<string, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "middle",
  MID: "middle",
  BOTTOM: "bottom",
  BOT: "bottom",
  DUO_CARRY: "bottom",
  UTILITY: "utility",
  SUPPORT: "utility",
  DUO_SUPPORT: "utility",
};

export function positionIcon(position: string): string | undefined {
  const file = positionIconNames[position.toUpperCase()];
  return file
    ? `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${file}-blue.png`
    : undefined;
}

export function gameTypeName(gameType: string): string {
  const normalized = gameType.toUpperCase();
  if (normalized.includes("MATCHED")) return "匹配";
  if (normalized.includes("CUSTOM")) return "自定义";
  if (normalized.includes("TUTORIAL")) return "教程";
  return gameType || "标准对局";
}

const summonerSpellNames: Record<number, string> = {
  1: "净化",
  3: "虚弱",
  4: "闪现",
  6: "幽灵疾步",
  7: "治疗术",
  11: "惩戒",
  12: "传送",
  13: "清晰术",
  14: "引燃",
  21: "屏障",
  32: "标记",
  39: "标记",
  2201: "闪人",
  2202: "闪现",
  2203: "闪现",
};

export function spellName(spellId: number): string {
  return summonerSpellNames[spellId] ?? `召唤师技能 ${spellId}`;
}

export function matchKda(match: RecentMatch): string {
  return `${match.kills} / ${match.deaths} / ${match.assists}`;
}

export function kdaRatio(match: RecentMatch): string {
  return ((match.kills + match.assists) / Math.max(1, match.deaths)).toFixed(1);
}

export function durationLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

export function matchDate(timestamp: number): Date {
  return new Date(timestamp < 10_000_000_000 ? timestamp * 1000 : timestamp);
}

export function resolveGameDataAssetUri(path: string): string {
  return resolveCanonicalGameDataAssetUri(path);
}

export function championIcon(championId: number): string {
  return resolveCanonicalChampionIcon(championId);
}

export function itemIcon(itemId: number): string {
  return resolveCanonicalItemIcon(itemId);
}

export function spellIcon(spellId: number): string {
  return resolveCanonicalSpellIcon(spellId);
}

export function runeIcon(perkId: number): string | undefined {
  return resolveCanonicalRuneIcon(perkId);
}

export function profileIcon(profileIconId?: number): string {
  return resolveCanonicalProfileIcon(profileIconId);
}

const rankedTiers = new Set([
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "grandmaster",
  "challenger",
]);

export function rankedEmblem(tier?: string): string | undefined {
  const normalized = tier?.toLowerCase();
  return normalized && rankedTiers.has(normalized)
    ? `/ranks/${normalized}.png`
    : undefined;
}

const rankedTierNames: Record<string, string> = {
  IRON: "坚韧黑铁",
  BRONZE: "英勇黄铜",
  SILVER: "不屈白银",
  GOLD: "荣耀黄金",
  PLATINUM: "华贵铂金",
  EMERALD: "流光翡翠",
  DIAMOND: "璀璨钻石",
  MASTER: "超凡大师",
  GRANDMASTER: "傲世宗师",
  CHALLENGER: "最强王者",
};

export function rankedTierName(tier?: string): string {
  return tier ? rankedTierNames[tier.toUpperCase()] ?? tier : "未定级";
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("zh-CN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function matchGoldK(value: number): string {
  if (!Number.isFinite(value)) return "0.00k";
  return `${(Math.max(0, value) / 1000).toFixed(2)}k`;
}

export function damageNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const truncated = Math.trunc(value * 100) / 100;
  return new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: Number.isInteger(truncated) ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(truncated);
}
