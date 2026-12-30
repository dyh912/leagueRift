import type { ChampionMetadata, GameDataMetadata, GameDataRegistry, PerkMetadata } from "@leaguerift/game-bridge";
import type { GameDataCollection, GameDataSource } from "./gameData.types";
import { cdragonPatch, numericGameVersion } from "./gameDataVersion";
import { actualGameDataEntryLocale, gameDataLocaleCandidates, requestedGameDataLocale, type GameDataLocale } from "./gameDataLocale";
export { mergeGameDataRegistries } from "./gameData.merge";
export { readRecentGameDataRegistry, writeRecentGameDataRegistry } from "./gameData.cache";
import { reportGameDataDiagnostic } from "./gameData.diagnostics";

export interface GameDataFallbackCandidate<T> {
  source: GameDataSource;
  value?: T;
}

export interface ResolvedGameData<T> {
  source: GameDataSource;
  value: T;
}

const defaultIsValid = <T>(value: T | undefined): value is T => value !== undefined && value !== null;

/**
 * 集中维护数据回退顺序：LCU 数据最具权威性，其余来源时效性依次递减但仍可渲染。
 */
export function resolveGameDataFallback<T>(
  candidates: readonly GameDataFallbackCandidate<T>[],
  isValid: (value: T | undefined) => value is T = defaultIsValid,
): ResolvedGameData<T> | undefined {
  for (const candidate of candidates) {
    if (isValid(candidate.value)) return { source: candidate.source, value: candidate.value };
  }
  return undefined;
}

export function orderedGameDataCandidates<T>(input: {
  lcu?: T;
  recentCache?: T;
  builtin?: T;
  cdragon?: T;
}): GameDataFallbackCandidate<T>[] {
  return [
    { source: "lcu", value: input.lcu },
    { source: "cache", value: input.recentCache },
    { source: "cdragon", value: input.cdragon },
    { source: "builtin", value: input.builtin },
  ];
}

export const gameDataCollections: readonly GameDataCollection[] = [
  "champions",
  "items",
  "perks",
  "perkStyles",
  "summonerSpells",
  "augments",
  "queues",
  "maps",
  "gameModeMutators",
];

function metadata(id: number, name: string, iconPath?: string): GameDataMetadata {
  return { id, name, ...(iconPath ? { iconPath } : {}) };
}

/** 轻量离线种子数据：仅保证基础可渲染性，而非第二份全量数据转储。 */
export function createBuiltinGameDataRegistry(): GameDataRegistry {
  const champions: ChampionMetadata[] = [
    { id: 1, name: "黑暗之女", alias: "Annie" },
    { id: 64, name: "盲僧", alias: "LeeSin" },
    { id: 103, name: "九尾妖狐", alias: "Ahri" },
    { id: 145, name: "虚空之女", alias: "Kaisa" },
    { id: 202, name: "戏命师", alias: "Jhin" },
  ];
  return {
    version: "builtin",
    locale: "zh_cn",
    champions,
    items: [1001, 3078, 4646, 6655, 6672].map((id) => metadata(id, `装备 ${id}`, `DATA/Items/Icons2D/${id}.png`)),
    perks: [8005, 8112, 8214, 8351, 8437].map((id) => ({
      id,
      name: `符文 ${id}`,
      shortDesc: "",
      longDesc: "",
      iconPath: `ASSETS/Perks/${id}.png`,
    } satisfies PerkMetadata)),
    perkStyles: [8000, 8100, 8200, 8300, 8400].map((id) => metadata(id, `符文系 ${id}`)),
    summonerSpells: [1, 3, 4, 6, 7, 11, 12, 14, 21, 32].map((id) => metadata(id, `召唤师技能 ${id}`)),
    augments: [],
    queues: [0, 400, 420, 430, 440, 450, 490, 700, 830, 840, 850, 1020, 1300, 1400, 1700, 1710, 1810, 1820, 1830, 1840, 900, 1021, 1300].map((id) => metadata(id, `模式 ${id}`)),
    maps: [1, 11, 12, 21, 22, 30, 33].map((id) => metadata(id, id === 12 ? "嚎哭深渊" : id === 30 ? "斗魂竞技场" : `地图 ${id}`)),
    gameModeMutators: [],
  };
}

function nonEmpty<T>(value: T[] | undefined): value is T[] {
  return Array.isArray(value) && value.length > 0;
}

export function hasUsableGameData(registry?: GameDataRegistry): boolean {
  return Boolean(registry && gameDataCollections.some((key) => nonEmpty(registry[key] as unknown[] | undefined)));
}

type CDragonEndpoint = { key: GameDataCollection; path: string };
const cdragonEndpoints: readonly CDragonEndpoint[] = [
  { key: "champions", path: "champion-summary.json" },
  { key: "items", path: "items.json" },
  { key: "perks", path: "perks.json" },
  { key: "perkStyles", path: "perkstyles.json" },
  { key: "summonerSpells", path: "summoner-spells.json" },
  { key: "augments", path: "cherry-augments.json" },
  { key: "queues", path: "queues.json" },
  { key: "maps", path: "maps.json" },
  { key: "gameModeMutators", path: "game-mode-mutators.json" },
];

function asEntryArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") return Object.values(value);
  return [];
}

function normalizeCDragonEntries(key: GameDataCollection, value: unknown): unknown[] {
  if (key === "perkStyles" && value && typeof value === "object" && "styles" in value) {
    value = (value as { styles: unknown }).styles;
  }
  return asEntryArray(value).filter((entry): entry is Record<string, unknown> => {
    if (!entry || typeof entry !== "object") return false;
    const id = Number((entry as Record<string, unknown>).id);
    return Number.isFinite(id);
  }).map((entry) => {
    const record = entry as Record<string, unknown>;
    const normalized: Record<string, unknown> = { ...record, id: Number(record.id) };
    if (key === "champions") {
      return { ...normalized, name: String(record.name ?? record.alias ?? normalized.id), alias: String(record.alias ?? record.name ?? normalized.id) };
    }
    return normalized;
  });
}

/** 单个后台数据提供方负责补齐缺失集合以及条目级装备数据。 */
export async function fetchCDragonGameDataCollections(collections: readonly GameDataCollection[], gameVersion?: string, locale: GameDataLocale = requestedGameDataLocale()): Promise<GameDataRegistry | undefined> {
  if (typeof fetch !== "function" || !collections.length) return undefined;
  {
    const patch = cdragonPatch(gameVersion);
    const requested = new Set(collections);
    const entries = await Promise.all(cdragonEndpoints.filter(({ key }) => requested.has(key)).map(async ({ key, path }) => {
      for (const candidateLocale of gameDataLocaleCandidates(locale)) {
        for (const version of patch === "latest" ? [patch] : [patch, "latest"]) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 3500);
          try {
            const root = `https://raw.communitydragon.org/${version}/plugins/rcp-be-lol-game-data/global/${candidateLocale}/v1`;
            const response = await fetch(`${root}/${path}`, { signal: controller.signal });
            if (!response.ok) continue;
            const data = normalizeCDragonEntries(key, await response.json());
            if (!data.length) continue;
            if (version === "latest" && patch !== "latest") reportGameDataDiagnostic("VERSION_MISMATCH", { collection: key, requestedVersion: gameVersion, resourceVersion: "latest" });
            if (candidateLocale !== locale) reportGameDataDiagnostic("LOCALIZED_METADATA_UNAVAILABLE", { collection: key, requestedLocale: locale, locale: candidateLocale });
            return [key, data, version === "latest" ? "latest" : gameVersion ?? version, candidateLocale] as const;
          } catch { /* 指定版本源拉取失败，显式回退至 latest 终极兜底源。 */ }
          finally { clearTimeout(timeout); }
        }
      }
      reportGameDataDiagnostic("CDRAGON_UNAVAILABLE", { collection: key, gameVersion });
      return [key, [], undefined, undefined] as const;
    }));
    const registry = { version: gameVersion && numericGameVersion(gameVersion) ? gameVersion : "cdragon" } as GameDataRegistry;
    registry.locale = locale;
    registry.collectionLocales = {};
    registry.entryMetadata = {};
    registry.collectionVersions = {};
    for (const key of gameDataCollections) (registry as unknown as Record<string, unknown>)[key] = [];
    for (const [key, value, version, entryLocale] of entries) {
      (registry as unknown as Record<string, unknown>)[key] = value;
      if (version) registry.collectionVersions[key] = version;
      if (entryLocale) registry.collectionLocales[key] = entryLocale;
      registry.entryMetadata[key] = Object.fromEntries(value.map((entry) => {
        const record = entry as { id: number };
        return [record.id, { source: "cdragon", version, locale: actualGameDataEntryLocale(record, entryLocale) }];
      }));
    }
    return hasUsableGameData(registry) ? registry : undefined;
  }
}

/** 兼容包装函数，供显式请求完整数据集的调用方使用。 */
export function fetchCDragonGameDataRegistry(): Promise<GameDataRegistry | undefined> {
  return fetchCDragonGameDataCollections(gameDataCollections);
}

export function missingGameDataCollections(sources: Partial<Record<GameDataCollection, GameDataSource>>): GameDataCollection[] {
  // 内置数据仅是稀疏渲染种子，并非权威完整集合。
  return gameDataCollections.filter((key) => !sources[key] || sources[key] === "builtin");
}
