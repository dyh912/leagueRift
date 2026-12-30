import { invoke } from "@tauri-apps/api/core";
import type { DraftSide } from "@leaguerift/domain";

export interface ChampionSyncContext {
  lobbyName: string;
  gameId: string | null;
  sessionId: number | null;
  localCellId: number;
  side: DraftSide;
}
export interface ChampionSyncState {
  context: ChampionSyncContext;
  championId: number | null;
  locked: boolean;
  canPick: boolean;
}
export interface ChampionSyncResult {
  state: "MATCH" | "MISMATCH" | "PENDING" | "UNAVAILABLE";
  observedChampionId?: number | null;
  message: string;
}
export const supportsChampionSync = () => "__TAURI_INTERNALS__" in window;
export const readChampionSyncState = () => invoke<ChampionSyncState>("lcu_get_champion_sync_state");
export const writeChampionSync = (championId: number, forbiddenChampionIds: number[], lock: boolean, context: ChampionSyncContext) =>
  invoke<ChampionSyncResult>("lcu_sync_champion_pick", { request: { championId, forbiddenChampionIds, lock, context } });
