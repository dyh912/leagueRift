import { ensureGameDataLoaded, getGameDataSnapshot, waitForGameDataBackground } from "../../game-data/GameDataStore";
import { resolveGameDataAssetUri } from "../../game-data/gameData.assets";
import type { ArenaAugmentRaw, ArenaAugmentView } from "./arenaAugmentTypes";



function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function arenaAugmentId(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    const next = text(value).trim();
    if (next) return next;
  }
  return undefined;
}

function rarityLabel(value: unknown): string | undefined {
  const raw = text(value).trim();
  if (!raw) return undefined;
  return raw.replace(/^k/i, "");
}

export function cdragonAssetUrl(path?: string): string | undefined {
  return path ? resolveGameDataAssetUri(path) : undefined;
}

export function arenaAugmentViewFromMetadata(entry: unknown): ArenaAugmentView | undefined {
  const raw = object(entry) as ArenaAugmentRaw;
  const id = arenaAugmentId(raw.id ?? raw.augmentId ?? raw.augmentID);
  if (id === undefined) return undefined;

  const iconPath = firstText(raw.augmentSmallIconPath, raw.iconPath, raw.icon, raw.imagePath);
  const iconUrl = firstText(raw.iconUrl, raw.imageUrl) || cdragonAssetUrl(iconPath);
  return {
    id,
    name: firstText(raw.nameTRA, raw.name, raw.apiName) || `斗魂强化 ${id}`,
    iconPath,
    iconUrl,
    tooltip: firstText(raw.tooltip, raw.description, raw.shortDesc, raw.longDesc),
    rarity: rarityLabel(raw.rarity),
    raw,
  };
}

export function normalizeArenaAugment(entry: unknown): ArenaAugmentView | undefined {
  return arenaAugmentViewFromMetadata(entry);
}

/** 仅为兼容层适配器；权威注册表与网络生命周期统一由 GameDataStore 管理。 */
export async function loadArenaAugmentRegistry(): Promise<ReadonlyMap<number, ArenaAugmentView>> {
  await ensureGameDataLoaded();
  await waitForGameDataBackground();
  const registry = new Map<number, ArenaAugmentView>();
  for (const entry of Object.values(getGameDataSnapshot().augments)) {
    const augment = arenaAugmentViewFromMetadata(entry);
    if (augment) registry.set(augment.id, augment);
  }
  return registry;
}

export async function loadArenaAugmentList(): Promise<ArenaAugmentView[]> {
  return [...(await loadArenaAugmentRegistry()).values()];
}
