import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { resolveLcuAsset, resolveMetadataAsset, resolveSpellIcon } from "../game-data/gameData.assets";

type Json = Record<string, unknown>;

export function lcuGameDataAsset(path?: string): string | undefined {
  if (!path) return undefined;
  return resolveLcuAsset(path);
}

export function metadataIcon(entry?: Pick<GameDataMetadata, "iconPath"> & Json): string | undefined {
  return resolveMetadataAsset(entry, () => undefined);
}

export function summonerSpellIcon(spellId: number, entry?: GameDataMetadata): string {
  return metadataIcon(entry) || resolveSpellIcon(spellId);
}
