import { invoke } from "@tauri-apps/api/core";
import { hasLocalLcuAssetProtocol } from "../../shared/assets/lcuAssetOrigin";
import { resetGameAssetFailures } from "./gameAssetFailures";
import { refreshGameData } from "./GameDataStore";

export type GameAssetCacheMetrics = {
  memoryHit: number;
  diskHit: number;
  lcuHit: number;
  cdragonHit: number;
  fallbackFailure: number;
};

export async function clearGameDataAssetCache(): Promise<void> {
  if (hasLocalLcuAssetProtocol()) await invoke("clear_game_asset_cache");
  resetGameAssetFailures();
  window.localStorage?.removeItem("leaguerift:game-data-registry:v1");
  await refreshGameData({ force: true });
}

export async function readGameAssetCacheMetrics(): Promise<GameAssetCacheMetrics | undefined> {
  if (!hasLocalLcuAssetProtocol()) return undefined;
  return invoke<GameAssetCacheMetrics>("game_asset_cache_metrics");
}
