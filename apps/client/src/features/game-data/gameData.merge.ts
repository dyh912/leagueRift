import type { GameDataRegistry, MergedGameDataCollection, GameDataMetadata } from "@leaguerift/game-bridge";
import type { GameDataCollection, GameDataSource } from "./gameData.types";
import { isLocalizedGameDataEntry, localizedGameDataValue, normalizeGameDataLocale, requestedGameDataLocale, type GameDataLocale } from "./gameDataLocale";
import { numericGameVersion } from "./gameDataVersion";

export function mergeGameDataRegistries(lcu?: GameDataRegistry, cache?: GameDataRegistry, builtin?: GameDataRegistry, cdragon?: GameDataRegistry, locale: GameDataLocale = requestedGameDataLocale()): { registry: GameDataRegistry; sources: Partial<Record<GameDataCollection, GameDataSource>> } {
  const version = lcu?.version ?? cache?.version ?? cdragon?.version ?? builtin?.version;
  const registry = { version, locale, collectionVersions: {}, collectionLocales: {}, entryMetadata: {} } as GameDataRegistry;
  const sources: Partial<Record<GameDataCollection, GameDataSource>> = {};
  registry.mapAssets = {
    ...(cdragon?.version === version ? cdragon?.mapAssets : {}),
    ...(cache?.version === version ? cache?.mapAssets : {}),
    ...lcu?.mapAssets,
  };
  const providers: [GameDataSource, GameDataRegistry | undefined][] = [["lcu", lcu], ["cache", cache], ["cdragon", cdragon], ["builtin", builtin]];
  const collections: GameDataCollection[] = ["champions", "items", "perks", "perkStyles", "summonerSpells", "augments", "queues", "maps", "gameModeMutators"];
  for (const key of collections) {
    const entries: MergedGameDataCollection<GameDataMetadata> = {};
    const ranks = new Map<number, number>();
    for (const [source, provider] of providers) {
      for (const value of provider?.[key] ?? []) {
        const saved = provider?.entryMetadata?.[key]?.[value.id];
        const resourceVersion = saved?.version ?? provider?.collectionVersions?.[key] ?? provider?.version;
        const resourceLocale = normalizeGameDataLocale(saved?.locale ?? provider?.collectionLocales?.[key] ?? provider?.locale);
        const provenance = { source, version: resourceVersion, locale: resourceLocale };
        const localized = isLocalizedGameDataEntry(provenance, locale);
        const sameVersion = !numericGameVersion(version) || resourceVersion === version;
        if (source === "cache" && (!sameVersion || !localized)) continue;
        // 本地化文本始终优先于默认或未知语言结构，其次按提供方数据新鲜度排序。
        const rank = localized ? source === "lcu" ? 0 : source === "cache" ? 1 : source === "cdragon" ? sameVersion ? 2 : 3 : 4 : source === "builtin" ? 5 : 6;
        if ((ranks.get(value.id) ?? Infinity) <= rank) {
          if (!localized && entries[value.id]) {
            // 中文渲染种子可能缺少价格或合成路线，可由英文结构化回退数据补全。
            entries[value.id].value = { ...localizedGameDataValue(value, resourceLocale, locale), ...entries[value.id].value };
          }
          continue;
        }
        ranks.set(value.id, rank);
        entries[value.id] = { value: { ...entries[value.id]?.value, ...localizedGameDataValue(value, resourceLocale, locale) }, ...provenance };
      }
    }
    const selected = Object.values(entries).sort((a, b) => (ranks.get(a.value.id) ?? 9) - (ranks.get(b.value.id) ?? 9));
    (registry as unknown as Record<string, unknown>)[key] = selected.map((entry) => entry.value);
    registry.entryMetadata![key] = Object.fromEntries(selected.map(({ value, ...origin }) => [value.id, origin]));
    const first = selected[0];
    if (first) {
      sources[key] = first.source;
      registry.collectionVersions![key] = first.version;
      registry.collectionLocales![key] = first.locale;
    }
  }
  return { registry, sources };
}
