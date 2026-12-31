import type { GameDataMetadata } from "@leaguerift/game-bridge";
import type { GameDataEntryProvenance } from "@leaguerift/game-bridge";
import { localizedGameDataValue, requestedGameDataLocale, isLocalizedGameDataEntry } from "../gameDataLocale";
import { getGameDataSnapshot } from "../GameDataStore";
import { getPerkStyle } from "../gameData.selectors";
import { getAugmentIconCandidates, getGameDataAssetCandidates, getItemIconCandidates, getPerkIconCandidates, getSpellIconCandidates } from "../gameData.assets";
import { reportGameDataDiagnostic } from "../gameData.diagnostics";
import type { GameDataCollection, GameDataSnapshot } from "../gameData.types";
import { itemDataDescription } from "../../matches/roleQuestReward";
import { parseRiotDescription } from "./richDescription";
import type { AugmentDetailVM, ItemDetailVM, PerkDetailVM, RichGameDataVM, SummonerSpellDetailVM } from "./gameDataDisplay.types";

const string = (value: unknown): string | undefined => typeof value === "string" && value.trim() ? value : undefined;
const finite = (value: unknown): number | undefined => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const numericList = (value: unknown): number[] => Array.isArray(value) ? value.filter((v): v is number => finite(v) !== undefined) : [];
const unique = (value: string[]): string[] => [...new Set(value)];
type ResolvedEntry = GameDataEntryProvenance & { value?: GameDataMetadata; localized: boolean };
function resolveEntry(collection: Exclude<GameDataCollection, "champions">, id: number, supplied: GameDataMetadata | undefined, snapshot: GameDataSnapshot): ResolvedEntry {
  const locale = requestedGameDataLocale();
  const stored = snapshot[collection][id];
  const origin = snapshot.entryMetadata?.[collection]?.[id] ?? { source: snapshot.sources[collection] ?? "builtin", version: snapshot.collectionVersions?.[collection] ?? snapshot.version, locale: snapshot.collectionLocales?.[collection] ?? snapshot.locale };
  const versionCompatible = !snapshot.version || snapshot.version === "builtin" || snapshot.version === "cdragon" || origin.version === snapshot.version || (origin.source === "cdragon" && origin.version === "latest");
  const compatible = versionCompatible && (origin.source !== "cache" || (origin.version === snapshot.version && isLocalizedGameDataEntry(origin, locale)));
  if (stored && compatible && origin.source !== "builtin" && isLocalizedGameDataEntry(origin, locale)) return { ...origin, value: stored, localized: true };
  const safeSupplied = supplied && localizedGameDataValue(supplied, typeof supplied.locale === "string" ? supplied.locale : undefined, locale);
  const hasSuppliedText = safeSupplied && [safeSupplied.name, safeSupplied.nameTRA, itemDataDescription(safeSupplied), safeSupplied.tooltip].some((v) => string(v));
  if (hasSuppliedText) return { source: "supplied", version: typeof supplied?.version === "string" ? supplied.version : undefined, locale: typeof supplied?.locale === "string" ? supplied.locale : undefined, value: safeSupplied, localized: true };
  if (!stored && supplied) return { source: "supplied", version: typeof supplied.version === "string" ? supplied.version : undefined, locale: typeof supplied.locale === "string" ? supplied.locale : undefined, value: safeSupplied, localized: false };
  const value = compatible && stored ? localizedGameDataValue(stored, origin.locale, locale) : safeSupplied;
  return { ...origin, value, localized: Boolean(value && (string(value.name) || itemDataDescription(value))) };
}
function base(id: number, resolved: ResolvedEntry, collection: GameDataCollection, name: string, icons: string[], snapshot: GameDataSnapshot): RichGameDataVM {
  const entry = resolved.value;
  const description = resolved.localized ? parseRiotDescription(itemDataDescription(entry) || string(entry?.tooltip), `${collection}:${id}`) : undefined;
  if (resolved.version === "latest" && snapshot.version && snapshot.version !== "cdragon" && snapshot.version !== "builtin") reportGameDataDiagnostic("VERSION_MISMATCH", { collection, id, version: snapshot.version, resourceVersion: resolved.version });
  const missingReason = !resolved.localized && entry ? "LOCALIZED_METADATA_UNAVAILABLE" : !entry ? collection === "augments" ? "UNKNOWN_SPECIAL_MODE_ID" : "METADATA_NOT_FOUND" : !description ? "DESCRIPTION_NOT_FOUND" : undefined;
  if (missingReason) reportGameDataDiagnostic(missingReason, { collection, id, version: resolved.version, source: resolved.source, locale: resolved.locale });
  return { id, name: string(entry?.name) ?? name, iconCandidates: unique([...getGameDataAssetCandidates(entry?.iconPath), ...icons]), description,
    source: resolved.source, locale: resolved.locale, gameVersion: resolved.version, missingReason };
}

export function itemDetailVM(id: number, supplied?: GameDataMetadata, references?: ReadonlyMap<number, Record<string, unknown>>, snapshot = getGameDataSnapshot(), depth = 0): ItemDetailVM {
  const resolved = resolveEntry("items", id, supplied ?? references?.get(id) as GameDataMetadata | undefined, snapshot);
  const item = resolved.value;
  const reference = (refId: number) => {
    const detail = depth < 1 ? itemDetailVM(refId, undefined, references, snapshot, depth + 1) : undefined;
    const entry = resolveEntry("items", refId, references?.get(refId) as GameDataMetadata | undefined, snapshot).value;
    return { id: refId, name: detail?.name ?? string(entry?.name) ?? `装备 ${refId}`, iconCandidates: detail?.iconCandidates ?? unique([...getGameDataAssetCandidates(string(entry?.iconPath)), ...getItemIconCandidates(refId)]), price: finite(entry?.price), priceTotal: finite(entry?.priceTotal), detail };
  };
  const vm = base(id, resolved, "items", `装备 ${id}`, getItemIconCandidates(id), snapshot);
  // 已验证的装备数据结构不含结构化效果对象；请保持拳头原始语义段落完整，
  // 绝不能将 active:boolean 臆造为独立的主动效果描述。
  const stats = vm.description?.nodes.flatMap((node) => node.semantic === "stats" ? [{ description: { nodes: [node], unresolvedTokens: vm.description?.unresolvedTokens ?? [] } }] : []) ?? [];
  return { ...vm, price: finite(item?.price), priceTotal: finite(item?.priceTotal), stats, passives: [],
    from: numericList(item?.from).map(reference), to: numericList(item?.to).map(reference) };
}
export function summonerSpellDetailVM(id: number, supplied?: GameDataMetadata, snapshot = getGameDataSnapshot()): SummonerSpellDetailVM {
  const spell = resolveEntry("summonerSpells", id, supplied, snapshot);
  const cooldown = finite(spell.value?.cooldown);
  const cooldowns = [...new Set([...(cooldown === undefined ? [] : [cooldown]), ...numericList(spell.value?.cooldownCoefficients)])];
  return { ...base(id, spell, "summonerSpells", `召唤师技能 ${id}`, getSpellIconCandidates(id), snapshot), cooldowns,
    summonerLevel: finite(spell.value?.summonerLevel), gameModes: Array.isArray(spell.value?.gameModes) ? spell.value.gameModes.filter((v): v is string => typeof v === "string") : [] };
}
export function perkDetailVM(id: number, supplied?: GameDataMetadata, snapshot = getGameDataSnapshot()): PerkDetailVM {
  const isStyle = Boolean(getPerkStyle(id, snapshot)) || [8000,8100,8200,8300,8400].includes(id);
  const collection = isStyle ? "perkStyles" : "perks";
  const perk = resolveEntry(collection, id, supplied, snapshot);
  const style = Object.values(snapshot.perkStyles).find((s) => Array.isArray(s.slots) && s.slots.some((slot) => {
    const entry = slot as { perks?: unknown };
    return Array.isArray(entry?.perks) && entry.perks.includes(id);
  }));
  return { ...base(id, perk, collection, `${isStyle ? "符文系" : "符文"} ${id}`, getPerkIconCandidates(id), snapshot), isStyle, styleName: style ? localizedGameDataValue(style, snapshot.entryMetadata?.perkStyles?.[style.id]?.locale ?? snapshot.collectionLocales?.perkStyles ?? snapshot.locale).name : undefined };
}
export function augmentDetailVM(id: number, supplied?: GameDataMetadata, snapshot = getGameDataSnapshot()): AugmentDetailVM {
  const augment = resolveEntry("augments", id, supplied, snapshot);
  const name = string(augment.value?.nameTRA) ?? string(augment.value?.name) ?? `强化 ${id}`;
  const icon = string(augment.value?.augmentSmallIconPath);
  const rarity = string(augment.value?.rarity)?.replace(/^k/, "");
  return { ...base(id, augment, "augments", name, [...getGameDataAssetCandidates(icon), ...getAugmentIconCandidates(id)], snapshot), name, rarity };
}
