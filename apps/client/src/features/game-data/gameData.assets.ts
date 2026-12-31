import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { getGameDataSnapshot } from "./GameDataStore";
import { cdragonPatch } from "./gameDataVersion";
import { lcuAssetUrl } from "../../shared/assets/lcuAssetOrigin";
import { getAugment, getChampion, getItem, getPerk, getPerkStyle, getSummonerSpell } from "./gameData.selectors";

export type GameDataAssetKind = "champion" | "item" | "spell" | "rune" | "profile" | "lcu";

const communityDragonRoot = () => `https://raw.communitydragon.org/${cdragonPatch(getGameDataSnapshot().version)}/plugins/rcp-be-lol-game-data/global/default`;
const communityDragon = () => `${communityDragonRoot()}/v1`;

const summonerSpellImages: Record<number, string> = {
  1: "SummonerBoost.png",
  3: "SummonerExhaust.png",
  4: "SummonerFlash.png",
  6: "SummonerHaste.png",
  7: "SummonerHeal.png",
  11: "SummonerSmite.png",
  12: "SummonerTeleport.png",
  13: "SummonerMana.png",
  14: "SummonerDot.png",
  21: "SummonerBarrier.png",
  32: "SummonerSnowball.png",
};

const summonerSpellAssetPaths: Record<number, string> = {
  5: "DATA/Spells/Icons2D/Summoner_Backtrack.png",
  30: "DATA/Spells/Icons2D/Benevolence_Of_King_Poro_Icon.png",
  31: "DATA/Spells/Icons2D/Trailblazer_Poro_Icon.png",
  32: "DATA/Spells/Icons2D/Summoner_Mark.png",
  39: "DATA/Spells/Icons2D/Summoner_Mark.png",
  54: "DATA/Spells/Icons2D/Summoner_Empty.png",
  55: "DATA/Spells/Icons2D/Summoner_EmptySmite.png",
  2201: "DATA/Spells/Icons2D/Icon_SummonerSpell_Flee.2v2_Mode_Fighters.png",
  2202: "DATA/Spells/Icons2D/Summoner_flash.png",
  2203: "DATA/Spells/Icons2D/Summoner_flash.png",
};

const runeStyleImages: Record<number, string> = {
  8000: "Styles/7201_Precision.png",
  8100: "Styles/7200_Domination.png",
  8200: "Styles/7202_Sorcery.png",
  8300: "Styles/7203_Whimsy.png",
  8400: "Styles/7204_Resolve.png",
};

const keystoneImages: Record<number, string> = {
  8005: "Styles/Precision/PressTheAttack/PressTheAttack.png",
  8008: "Styles/Precision/LethalTempo/LethalTempoTemp.png",
  8010: "Styles/Precision/Conqueror/Conqueror.png",
  8021: "Styles/Precision/FleetFootwork/FleetFootwork.png",
  8112: "Styles/Domination/Electrocute/Electrocute.png",
  8128: "Styles/Domination/DarkHarvest/DarkHarvest.png",
  9923: "Styles/Domination/HailOfBlades/HailOfBlades.png",
  8214: "Styles/Sorcery/SummonAery/SummonAery.png",
  8229: "Styles/Sorcery/ArcaneComet/ArcaneComet.png",
  8230: "Styles/Sorcery/PhaseRush/PhaseRush.png",
  8351: "Styles/Inspiration/GlacialAugment/GlacialAugment.png",
  8360: "Styles/Inspiration/UnsealedSpellbook/UnsealedSpellbook.png",
  8369: "Styles/Inspiration/FirstStrike/FirstStrike.png",
  8437: "Styles/Resolve/GraspOfTheUndying/GraspOfTheUndying.png",
  8439: "Styles/Resolve/VeteranAftershock/VeteranAftershock.png",
  8465: "Styles/Resolve/Guardian/Guardian.png",
};

/**
 * 将游戏数据元数据路径转换为本地 LCU 资源协议唯一接受的路径格式。
 * 分类判断不区分大小写，但返回路径刻意保留原始大小写（如 ASSETS/Icons2D 等）。
 */
export function resolveLcuGameDataPath(path: string): string | null {
  const value = path.trim().split(/[?#]/, 1)[0];
  if (!value || value.includes("\\") || value.split("/").includes("..")) return null;
  const lower = value.toLowerCase();
  if (lower.startsWith("/lol-game-data/assets/")) return value;

  const normalized = value.replace(/^\/+/, "");
  const normalizedLower = normalized.toLowerCase();
  // 官方 map-assets 路径不含前导斜杠，保留其原始大小写。
  if (normalizedLower.startsWith("lol-game-data/assets/")) return `/${normalized}`;
  if (normalizedLower.startsWith("assets/") || normalizedLower.startsWith("data/")) {
    return `/lol-game-data/assets/${normalized}`;
  }
  if (!normalized || normalizedLower.startsWith("lol-game-data/")) return null;
  return `/lol-game-data/assets/v1/${normalized}`;
}

export function resolveGameDataAssetUri(path: string): string {
  if (/^(?:https?:|data:|blob:)/i.test(path)) return path;
  const lcuPath = resolveLcuGameDataPath(path);
  if (!lcuPath) return path;
  return lcuAssetUrl(lcuPath, undefined, getGameDataSnapshot().version) ?? resolveCDragonGameDataAssetUri(path);
}

/**
 * CDragon 以全小写存储资源目录，而 LCU 返回原始（常含大写）的游戏数据路径。
 * 必须将两种表示分离：本地保留 LCU 大小写是正确的，但直接传给 CDragon 会必然 404。
 */
export function resolveCDragonGameDataAssetUri(path: string): string {
  if (/^(?:https?:|data:|blob:)/i.test(path)) return path;
  const lcuPath = resolveLcuGameDataPath(path);
  if (!lcuPath) return path;
  const relative = lcuPath.slice("/lol-game-data/assets/".length).toLowerCase();
  return `${communityDragonRoot()}/${relative}`;
}

function metadataIcon(entry: unknown, fallback: string): string {
  const iconPath = entry && typeof entry === "object" && "iconPath" in entry
    ? (entry as { iconPath?: unknown }).iconPath
    : undefined;
  return typeof iconPath === "string" && iconPath ? resolveGameDataAssetUri(iconPath) : fallback;
}

export function resolveChampionIcon(id: number): string {
  return metadataIcon(getChampion(id), `${communityDragon()}/champion-icons/${id}.png`);
}

export function resolveItemIcon(id: number): string {
  return metadataIcon(getItem(id), `${communityDragon()}/item-icons/${id}.png`);
}

function uniqueCandidates(candidates: Array<string | undefined>): string[] {
  return [...new Set(candidates.filter((candidate): candidate is string => Boolean(candidate)))];
}

/** 桌面端构建优先使用本地 LCU，其次回退到独立有效的 CDragon URL。 */
export function getGameDataAssetCandidates(path?: string): string[] {
  const cdragon = path?.match(/^https:\/\/raw\.communitydragon\.org\/[^/]+\/plugins\/rcp-be-lol-game-data\/global\/default\/(.+?)(?:[?#].*)?$/i);
  if (cdragon) return uniqueCandidates([
    lcuAssetUrl(`/lol-game-data/assets/${cdragon[1]}`, undefined, getGameDataSnapshot().version) ?? undefined,
    path,
    resolveCDragonGameDataAssetUri(`/lol-game-data/assets/${cdragon[1]}`),
  ]);
  return path ? uniqueCandidates([
    resolveGameDataAssetUri(path),
    resolveCDragonGameDataAssetUri(path),
  ]) : [];
}

/** 有序且去重的候选列表可防止 LCU 元数据回退陷入死循环。 */
export function getItemIconCandidates(id: number): string[] {
  return uniqueCandidates([
    ...getGameDataAssetCandidates(getItem(id)?.iconPath),
    resolveGameDataAssetUri(`item-icons/${id}.png`),
    `${communityDragon()}/item-icons/${id}.png`,
  ]);
}

export function getChampionIconCandidates(id: number): string[] {
  const champion = getChampion(id) as (GameDataMetadata & { iconPath?: string }) | undefined;
  return uniqueCandidates([
    ...getGameDataAssetCandidates(champion?.iconPath),
    resolveGameDataAssetUri(`champion-icons/${id}.png`),
    `${communityDragon()}/champion-icons/${id}.png`,
  ]);
}

export function getSpellIconCandidates(id: number): string[] {
  return uniqueCandidates([
    ...getGameDataAssetCandidates(getSummonerSpell(id)?.iconPath),
    resolveGameDataAssetUri(`summoner-spell-icons/${id}.png`),
    `${communityDragon()}/summoner-spell-icons/${id}.png`,
    ...getGameDataAssetCandidates(summonerSpellAssetPaths[id]),
    ...getGameDataAssetCandidates("DATA/Spells/Icons2D/Summoner_Empty.png"),
  ]);
}

export function getPerkIconCandidates(id: number): string[] {
  const image = keystoneImages[id] ?? runeStyleImages[id];
  return uniqueCandidates([
    ...getGameDataAssetCandidates((getPerk(id) ?? getPerkStyle(id))?.iconPath),
    image ? `https://ddragon.leagueoflegends.com/cdn/img/perk-images/${image}` : undefined,
  ]);
}

export function getAugmentIconCandidates(id: number): string[] {
  return uniqueCandidates([
    ...getGameDataAssetCandidates(typeof getAugment(id)?.augmentSmallIconPath === "string" ? getAugment(id)?.augmentSmallIconPath as string : getAugment(id)?.iconPath),
    resolveGameDataAssetUri(`cherry-augments/${id}.png`),
    `${communityDragon()}/cherry-augments/${id}.png`,
  ]);
}

export function resolveSpellIcon(id: number): string {
  return getSpellIconCandidates(id)[0]
    ?? (summonerSpellImages[id]
      ? `${communityDragon()}/summoner-spell-icons/${id}.png`
      : resolveGameDataAssetUri("DATA/Spells/Icons2D/Summoner_Empty.png"));
}

export function resolveRuneIcon(id: number): string | undefined {
  return getPerkIconCandidates(id)[0];
}

export function getProfileIconCandidates(id?: number): string[] {
  const iconId = typeof id === "number" && Number.isFinite(id) && id >= 0 ? Math.trunc(id) : 29;
  const fallbackIconId = 29;
  return uniqueCandidates([
    resolveGameDataAssetUri(`profile-icons/${iconId}.jpg`),
    `${communityDragon()}/profile-icons/${iconId}.jpg`,
    `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${iconId}.jpg`,
    iconId !== fallbackIconId ? resolveGameDataAssetUri(`profile-icons/${fallbackIconId}.jpg`) : undefined,
    iconId !== fallbackIconId ? `${communityDragon()}/profile-icons/${fallbackIconId}.jpg` : undefined,
    "/leaguerift-icon.png",
  ]);
}

export function resolveProfileIcon(id?: number): string {
  // 桌面端优先通过本地 LCU 资源协议加载召唤师头像，避免直连外网 CDragon 失败导致头像裂图。
  if (typeof id === "number" && Number.isFinite(id) && id >= 0) {
    return resolveGameDataAssetUri(`profile-icons/${Math.trunc(id)}.jpg`);
  }
  return resolveGameDataAssetUri("champion-icons/0.png");
}

/** 通过安全协议解析 LCU 资源路径，CDragon 资源交由现有解析器处理。 */
export function resolveLcuAsset(path: string): string {
  return resolveGameDataAssetUri(path);
}

export function resolveMetadataAsset(
  entry: Pick<GameDataMetadata, "iconPath"> & Record<string, unknown> | undefined,
  fallback: () => string | undefined,
): string | undefined {
  const path = [entry?.iconPath, entry?.imagePath, entry?.loadScreenPath, entry?.tilePath]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0);
  return path ? resolveLcuAsset(path) : fallback();
}
