import type { SettingsLanguage } from "../settings/settings.types";
import { getAppSettings } from "../settings/settings.store";

export type GameDataLocale = "zh_cn" | "default";
export function resolveGameDataLocale(appLanguage: SettingsLanguage): GameDataLocale {
  switch (appLanguage) {
    case "zh-CN": default: return "zh_cn";
  }
}
export function requestedGameDataLocale(): GameDataLocale {
  return resolveGameDataLocale(getAppSettings().app.language);
}
export function normalizeGameDataLocale(locale?: string): string | undefined {
  const normalized = locale?.replace(/-/g, "_").toLowerCase();
  return normalized === "en_us" ? "default" : normalized;
}
export function gameDataLocaleCandidates(locale: GameDataLocale = requestedGameDataLocale()): GameDataLocale[] {
  return locale === "default" ? ["default"] : [locale, "default"];
}
export function isLocalizedGameDataEntry(entry: { locale?: string } | undefined, locale = requestedGameDataLocale()): boolean {
  return normalizeGameDataLocale(entry?.locale) === locale;
}

const textFields = ["name", "nameTRA", "description", "longDesc", "shortDesc", "tooltip", "displayName", "shortName", "detailedDescription"];
export function actualGameDataEntryLocale(value: object, providerLocale?: string): string | undefined {
  const locale = normalizeGameDataLocale(providerLocale);
  if (locale !== "zh_cn") return locale;
  const entry = value as Record<string, unknown>;
  const name = entry.name ?? entry.nameTRA;
  const description = [entry.longDesc, entry.description, entry.shortDesc, entry.tooltip].find((text) => typeof text === "string" && text.trim());
  for (const text of [name, description]) {
    const visible = typeof text === "string" ? text.replace(/<[^>]*>/g, "") : "";
    if (/[a-z]/i.test(visible) && !/[\u3400-\u9fff]/u.test(visible)) return "default";
  }
  return locale;
}
/** 对未知来源的历史或外部文本执行实际检测，而不是直接赋予应用当前语言环境。 */
export function localizedGameDataValue<T extends object>(value: T, locale: string | undefined, requested = requestedGameDataLocale()): T {
  if (normalizeGameDataLocale(locale) === requested) return value;
  const result = { ...value } as Record<string, unknown>;
  for (const field of textFields) {
    // 未标注语言但实为中文的元数据仍可使用，明确为英文的数据源则绝不采用。
    if (locale || requested !== "zh_cn" || typeof result[field] !== "string" || !/[\u3400-\u9fff]/u.test(result[field] as string)) delete result[field];
  }
  return result as T;
}
