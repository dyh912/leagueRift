import type { LeagueRiftIconName } from "../../ui/LeagueRiftIcon";

const baseCategories = [
  { id: "general", icon: "basic", label: "通用", description: "外观、窗口与应用更新" },
  { id: "ongoing", icon: "ongoing-game", label: "对局", description: "对局分析范围与加载顺序" },
  { id: "matches", icon: "match-history", label: "战绩", description: "战绩分页与详情加载" },
  { id: "privacy", icon: "privacy-security", label: "隐私", description: "本机显示隐私与本地数据边界" },
  { id: "storage", icon: "storage-cache", label: "存储与缓存", description: "本机缓存与偏好备份" },
  { id: "advanced", icon: "advanced-debug", label: "高级", description: "客户端状态与性能诊断" },
  { id: "about", icon: "about", label: "关于", description: "版本和运行环境" },
] as const;

export type SettingsCategoryItem = {
  readonly id: SettingsCategory;
  readonly icon: LeagueRiftIconName;
  readonly label: string;
  readonly description: string;
};

export type SettingsCategory = typeof baseCategories[number]["id"];

export const settingsCategories: ReadonlyArray<SettingsCategoryItem> = baseCategories;

export function visibleSettingsCategories(): ReadonlyArray<SettingsCategoryItem> {
  return baseCategories;
}

export const categoryMeta = Object.fromEntries(
  settingsCategories.map((category) => [category.id, category]),
) as Record<SettingsCategory, SettingsCategoryItem>;
