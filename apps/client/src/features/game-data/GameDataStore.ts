import { useEffect, useSyncExternalStore } from "react";
import type { GameDataRegistry } from "@leaguerift/game-bridge";
import { getGameDataRegistry } from "../../bridge";
import {
  createBuiltinGameDataRegistry,
  fetchCDragonGameDataCollections,
  hasUsableGameData,
  mergeGameDataRegistries,
  gameDataCollections,
  readRecentGameDataRegistry,
  writeRecentGameDataRegistry,
} from "./gameData.fallback";
import type { GameDataSnapshot } from "./gameData.types";
import { requestedGameDataLocale, isLocalizedGameDataEntry } from "./gameDataLocale";
import { reportGameDataDiagnostic } from "./gameData.diagnostics";

export type { GameDataSnapshot } from "./gameData.types";

export const EMPTY_GAME_DATA_SNAPSHOT: GameDataSnapshot = {
  champions: {},
  items: {},
  perks: {},
  perkStyles: {},
  summonerSpells: {},
  augments: {},
  queues: {},
  maps: {},
  gameModeMutators: {},
  sources: {},
};

let snapshot = EMPTY_GAME_DATA_SNAPSHOT;
export type GameDataStatus = "idle" | "loading" | "ready" | "error";
let status: GameDataStatus = "idle";
let loadingPromise: Promise<GameDataSnapshot> | undefined;
let backgroundPromise: Promise<void> | undefined;
let generation = 0;
let lastError: unknown;
const listeners = new Set<() => void>();

function indexById<T extends { id: number }>(entries: T[] | undefined): Record<number, T> {
  return (entries ?? []).reduce<Record<number, T>>((result, entry) => {
    if (Number.isFinite(entry.id)) result[entry.id] = entry;
    return result;
  }, {});
}

function normalize(registry: GameDataRegistry, sources: GameDataSnapshot["sources"] = {}): GameDataSnapshot {
  return {
    mapAssets: registry.mapAssets,
    version: registry.version,
    locale: registry.locale,
    collectionLocales: registry.collectionLocales,
    entryMetadata: registry.entryMetadata,
    collectionVersions: registry.collectionVersions,
    champions: indexById(registry.champions),
    items: indexById(registry.items),
    perks: indexById(registry.perks),
    perkStyles: indexById(registry.perkStyles),
    summonerSpells: indexById(registry.summonerSpells),
    augments: indexById(registry.augments),
    queues: indexById(registry.queues),
    maps: indexById(registry.maps),
    gameModeMutators: indexById(registry.gameModeMutators),
    sources,
  };
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function ensureGameDataLoaded(): Promise<GameDataSnapshot> {
  if (loadingPromise) return loadingPromise;
  if (status === "ready") return Promise.resolve(snapshot);
  const requestGeneration = ++generation;
  backgroundPromise = undefined;
  status = "loading";
  lastError = undefined;
  notify();
  loadingPromise = (async () => {
    const locale = requestedGameDataLocale();
    const recentCache = readRecentGameDataRegistry(undefined, undefined, locale);
    const builtin = createBuiltinGameDataRegistry();
    // 在 LCU 解析期间先使用种子图标渲染，避免阻塞消费方。
    // 在获知当前客户端版本前，上一次会话的缓存不能视为权威数据。
    const seed = mergeGameDataRegistries(undefined, undefined, builtin, undefined, locale);
    snapshot = normalize(seed.registry, seed.sources);
    status = "ready";
    notify();
    const lcu = await getGameDataRegistry().catch(() => {
      reportGameDataDiagnostic("LCU_UNAVAILABLE", { collection: "registry" });
      return undefined;
    });
    if (requestGeneration !== generation) return snapshot;
    const compatibleCache = lcu ? lcu.version ? readRecentGameDataRegistry(undefined, lcu.version, locale) : undefined : recentCache;
    const preliminary = mergeGameDataRegistries(lcu, compatibleCache, builtin, undefined, locale);
    if (hasUsableGameData(lcu)) writeRecentGameDataRegistry(preliminary.registry);
    snapshot = normalize(preliminary.registry, preliminary.sources);
    status = "ready";
    notify();
    // 即使 LCU 返回了非空列表，装备仍需条目级数据补全。
    const missing = gameDataCollections.filter((key) => key === "items" || !isLocalizedGameDataEntry({ locale: preliminary.registry.collectionLocales?.[key] }, locale) || !["lcu", "cache"].includes(preliminary.sources[key] ?? ""));
    if (missing.length) {
      backgroundPromise = fetchCDragonGameDataCollections(missing, preliminary.registry.version, locale).then((cdragon) => {
        if (!cdragon || requestGeneration !== generation) return;
        const merged = mergeGameDataRegistries(lcu, compatibleCache, builtin, cdragon, locale);
        snapshot = normalize(merged.registry, merged.sources);
        writeRecentGameDataRegistry(merged.registry);
        notify();
      }).catch(() => { /* 后台数据提供方失败不得使已有可用数据失效。 */ });
    }
    return snapshot;
  })()
    .catch((error) => {
      if (requestGeneration !== generation) return snapshot;
      status = "error";
      lastError = error;
      notify();
      throw error;
    })
    .finally(() => {
      if (requestGeneration === generation) loadingPromise = undefined;
    });
  return loadingPromise;
}

/** 显式失效是触发注册表真正重载的唯一常规入口。 */
export async function refreshGameData({ force = false }: { force?: boolean } = {}): Promise<GameDataSnapshot> {
  if (force) { generation++; loadingPromise = undefined; status = "idle"; }
  return ensureGameDataLoaded();
}

/** 仅用于显式诊断与测试，页面渲染绝不等待该 Promise。 */
export function waitForGameDataBackground(): Promise<void> {
  return backgroundPromise ?? Promise.resolve();
}

export function useGameData(): GameDataSnapshot {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => EMPTY_GAME_DATA_SNAPSHOT,
  );
  useEffect(() => {
    void ensureGameDataLoaded();
  }, []);
  return value;
}

export function getGameDataSnapshot(): GameDataSnapshot {
  return snapshot;
}

export function getGameDataStatus(): { status: GameDataStatus; error?: unknown } {
  return lastError === undefined ? { status } : { status, error: lastError };
}

export function resetGameDataForTests(): void {
  snapshot = EMPTY_GAME_DATA_SNAPSHOT;
  generation++;
  status = "idle";
  loadingPromise = undefined;
  backgroundPromise = undefined;
  lastError = undefined;
  listeners.clear();
}
