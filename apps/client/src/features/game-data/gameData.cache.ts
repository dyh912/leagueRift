import type { GameDataRegistry } from "@leaguerift/game-bridge";
import { requestedGameDataLocale, type GameDataLocale } from "./gameDataLocale";

const legacyKey = "leaguerift:game-data-registry:v1";
export const gameDataRegistryCacheKey = (version: string, locale: string) => `leaguerift:game-data-registry:v2:${version}:${locale}`;
export function gameDataStorage(): Storage | undefined {
  try { return typeof window === "undefined" ? undefined : window.localStorage; } catch { return undefined; }
}
export function readRecentGameDataRegistry(storage = gameDataStorage(), version?: string, locale: GameDataLocale = requestedGameDataLocale()): GameDataRegistry | undefined {
  if (!storage) return undefined;
  try {
    // 绝不迁移未标注语言信息的英文文本；图片缓存独立管理。
    storage.removeItem(legacyKey);
    const requestedVersion = version ?? storage.getItem(`leaguerift:game-data-registry:v2:recent:${locale}`);
    if (!requestedVersion) return undefined;
    const raw = storage.getItem(gameDataRegistryCacheKey(requestedVersion, locale));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as GameDataRegistry;
    return parsed.locale === locale && parsed.version === requestedVersion ? parsed : undefined;
  } catch { return undefined; }
}
export function writeRecentGameDataRegistry(registry: GameDataRegistry, storage = gameDataStorage()): void {
  if (!storage || !registry.version || !registry.locale) return;
  try {
    storage.removeItem(legacyKey);
    storage.setItem(gameDataRegistryCacheKey(registry.version, registry.locale), JSON.stringify(registry));
    storage.setItem(`leaguerift:game-data-registry:v2:recent:${registry.locale}`, registry.version);
  } catch { /* 可选持久化不得阻塞元数据渲染。 */ }
}
