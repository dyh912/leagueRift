import { invoke } from "@tauri-apps/api/core";

export interface SavedPlayerRecord {
  targetPuuid: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  gameName: string;
  tagLine: string;
  tagText: string;
  updatedAt: number;
}

export interface UpsertSavedPlayerInput {
  targetPuuid: string;
  selfPuuid: string;
  region?: string;
  platformId?: string;
  gameName?: string;
  tagLine?: string;
  tagText: string;
}

const FALLBACK_STORAGE_KEY = "leaguerift.saved-players.v1";
const listeners = new Set<() => void>();
let revision = 0;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function notifySavedPlayersChanged(): void {
  revision += 1;
  listeners.forEach((listener) => listener());
}

export function getSavedPlayersRevision(): number {
  return revision;
}

export function subscribeSavedPlayers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function savedPlayerTagsFromText(tagText: string): string[] {
  return tagText
    .split(/[\n,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function readFallbackStore(): SavedPlayerRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPlayerRecord[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackStore(records: SavedPlayerRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // 非桌面预览环境下忽略存储配额不足错误。
  }
}

export async function listSavedPlayers(options: {
  selfPuuid?: string;
  targetPuuids?: string[];
  limit?: number;
} = {}): Promise<SavedPlayerRecord[]> {
  if (isTauriRuntime()) {
    return invoke<SavedPlayerRecord[]>("list_saved_players", {
      request: {
        selfPuuid: options.selfPuuid?.trim() || undefined,
        targetPuuids: options.targetPuuids?.length ? options.targetPuuids : undefined,
        limit: options.limit ?? 200,
      },
    });
  }
  const targetSet = options.targetPuuids?.length ? new Set(options.targetPuuids) : undefined;
  return readFallbackStore()
    .filter((record) => (!options.selfPuuid || record.selfPuuid === options.selfPuuid)
      && (!targetSet || targetSet.has(record.targetPuuid)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, options.limit ?? 200);
}

export async function upsertSavedPlayer(input: UpsertSavedPlayerInput): Promise<SavedPlayerRecord | null> {
  const tagText = input.tagText.trim().slice(0, 300);
  let result: SavedPlayerRecord | null;
  if (isTauriRuntime()) {
    result = await invoke<SavedPlayerRecord | null>("upsert_saved_player", {
      request: {
        targetPuuid: input.targetPuuid,
        selfPuuid: input.selfPuuid,
        region: input.region ?? "",
        platformId: input.platformId ?? "",
        gameName: input.gameName ?? "",
        tagLine: input.tagLine ?? "",
        tagText,
      },
    });
  } else {
    const records = readFallbackStore();
    const index = records.findIndex(
      (item) => item.selfPuuid === input.selfPuuid && item.targetPuuid === input.targetPuuid,
    );
    if (!tagText) {
      if (index >= 0) records.splice(index, 1);
      writeFallbackStore(records);
      result = null;
    } else {
      const existing = index >= 0 ? records[index] : undefined;
      const next: SavedPlayerRecord = {
        targetPuuid: input.targetPuuid,
        selfPuuid: input.selfPuuid,
        region: input.region?.trim() || existing?.region || "",
        platformId: input.platformId?.trim() || existing?.platformId || "",
        gameName: input.gameName?.trim() || existing?.gameName || "",
        tagLine: input.tagLine?.trim() || existing?.tagLine || "",
        tagText,
        updatedAt: Date.now(),
      };
      if (index >= 0) records[index] = next;
      else records.unshift(next);
      writeFallbackStore(records);
      result = next;
    }
  }
  notifySavedPlayersChanged();
  return result;
}

export async function deleteSavedPlayer(selfPuuid: string, targetPuuid: string): Promise<boolean> {
  let deleted: boolean;
  if (isTauriRuntime()) {
    deleted = await invoke<boolean>("delete_saved_player", {
      request: { selfPuuid, targetPuuid },
    });
  } else {
    const records = readFallbackStore();
    const next = records.filter(
      (item) => !(item.selfPuuid === selfPuuid && item.targetPuuid === targetPuuid),
    );
    deleted = next.length !== records.length;
    writeFallbackStore(next);
  }
  notifySavedPlayersChanged();
  return deleted;
}
