import {
  positionIcon,
  queueName,
  rankedEmblem,
} from "../../game-data";
import {
  resolveChampionIcon as championIcon,
  getGameDataAssetCandidates,
  resolveItemIcon as itemIcon,
  resolveProfileIcon as profileIcon,
  resolveRuneIcon as runeIcon,
  resolveSpellIcon as spellIcon,
} from "../../features/game-data/gameData.assets";
import type { QueueMetadata } from "@leaguerift/game-bridge";
import { lcuAssetUrl } from "./lcuAssetOrigin";
import { getGameDataSnapshot } from "../../features/game-data/GameDataStore";

export const FALLBACK_LOL_ICON = championIcon(0);

function positiveId(value?: number | string | null): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export function getChampionIcon(championId?: number | string | null): string {
  const id = positiveId(championId);
  return id ? championIcon(id) : FALLBACK_LOL_ICON;
}

export function getChampionIconUrl(championId?: number | string | null): string {
  const id = positiveId(championId);
  if (!id) return "";
  return lcuAssetUrl(`/lol-game-data/assets/v1/champion-icons/${id}.png`) ?? championIcon(id);
}

export function getProfileIcon(profileIconId?: number | string | null): string {
  const id = positiveId(profileIconId);
  return id ? profileIcon(id) : FALLBACK_LOL_ICON;
}

export function getItemIcon(itemId?: number | string | null): string {
  const id = positiveId(itemId);
  return id ? itemIcon(id) : FALLBACK_LOL_ICON;
}

export function getSummonerSpellIcon(spellId?: number | string | null): string {
  const id = positiveId(spellId);
  return id ? spellIcon(id) : FALLBACK_LOL_ICON;
}

export function getRuneIcon(perkId?: number | string | null): string {
  const id = positiveId(perkId);
  return id ? runeIcon(id) ?? FALLBACK_LOL_ICON : FALLBACK_LOL_ICON;
}

export function getLaneIcon(position?: string | null): string {
  return position ? positionIcon(position) ?? FALLBACK_LOL_ICON : FALLBACK_LOL_ICON;
}

export function getRankMiniIcon(tier?: string | null): string {
  return rankedEmblem(tier ?? undefined) ?? FALLBACK_LOL_ICON;
}

export function getQueueMapIconCandidates(
  metadata?: Pick<QueueMetadata, "mapIconUri" | "mapId" | "gameMode"> | null,
  mapAssets: Record<string, string> = getGameDataSnapshot().mapAssets ?? {},
): string[] {
  const mode = metadata?.gameMode?.toUpperCase();
  const paths = [
    metadata?.mapId && mode ? mapAssets[`${metadata.mapId}_${mode}`] : undefined,
    metadata?.mapIconUri,
    mode ? Object.entries(mapAssets).sort(([a], [b]) => a.localeCompare(b)).find(([key]) => key.endsWith(`_${mode}`))?.[1] : undefined,
    mapAssets["11_CLASSIC"],
  ];
  return [...new Set(paths.flatMap((path) => getGameDataAssetCandidates(path)))];
}

export function getQueueName(queueId?: number | string | null, gameMode?: string, mapId?: number): string {
  const id = Number(queueId);
  return Number.isFinite(id) && id > 0
    ? queueName(id, gameMode, false, mapId)
    : gameMode || "未知模式";
}
