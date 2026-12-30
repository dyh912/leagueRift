import {
  clampOngoingDetailCount,
  clampOngoingMatchCount,
  ongoingMatchCountOptions,
} from "../ongoing/ongoingSettings";
import {
  appSettingsStorageKey,
  defaultAppSettings,
  normalizeAppSettings,
  normalizeThemeId,
} from "./settings.defaults";
import type { AppSettings } from "./settings.types";

/**
 * 设置引入版本号之前写入的旧存储键。
 *
 * `leaguerift-theme`、实时对局场次以及已移除的导航/主题
 * 特效开关曾分散保存在独立键中。在此读取可保证现有安装
 * 平滑兼容；随后会清理已废弃键，防止残留旧值让早已移除的
 * 设置项重新生效。
 */
export const legacySettingsKeys = {
  settingsV3: "leaguerift:settings:v3",
  settingsV2: "leaguerift:settings:v2",
  theme: "leaguerift-theme",
  themeEffects: "leaguerift-theme-effects",
  glassLevel: "leaguerift-glass-level",
  featureVisibility: "leaguerift:feature-visibility:v1",
  ongoingMatchCount: "leaguerift:ongoing-match-count",
  ongoingDetailCount: "leaguerift:ongoing-detail-count",
} as const;

/** 设置重构后移除的旧键；会被忽略并清理。 */
export const removedSettingsKeys: string[] = [
  legacySettingsKeys.themeEffects,
  legacySettingsKeys.glassLevel,
  legacySettingsKeys.featureVisibility,
];

export type SettingsMigrationStorage = {
  getItem: (key: string) => string | null;
  removeItem: (key: string) => void;
};

export type SettingsMigrationResult = {
  settings: AppSettings;
  /** 不存在带版本配置且回退使用默认值或旧版配置时为 true。 */
  migrated: boolean;
  /** 值已迁移至新结构的旧存储键。 */
  migratedKeys: string[];
  /** 已从本地存储中删除的废弃键。 */
  removedKeys: string[];
};

function readLegacyOptionValue(raw: string | null, options: readonly number[]): number | undefined {
  if (raw === null) return undefined;
  const value = Number(raw);
  return options.includes(value) ? value : undefined;
}

export function migrateStoredSettings(storage: SettingsMigrationStorage): SettingsMigrationResult {
  const removedKeys: string[] = [];
  const migratedKeys: string[] = [];
  const versioned = storage.getItem(appSettingsStorageKey);
  const versionedV3 = storage.getItem(legacySettingsKeys.settingsV3);
  const versionedV2 = storage.getItem(legacySettingsKeys.settingsV2);
  const legacyVersioned = versionedV3 ?? versionedV2;
  if (versioned || legacyVersioned) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(versioned ?? legacyVersioned ?? "") as unknown;
    } catch {
      parsed = undefined;
    }
    if (parsed) {
      // 带版本号的配置优先；仍会顺带清理废弃键，避免旧版本
      // 安装长期残留无效配置。
      for (const key of removedSettingsKeys) {
        if (storage.getItem(key) !== null) {
          storage.removeItem(key);
          removedKeys.push(key);
        }
      }
      if (!versioned) {
        const migratedVersionedKey = versionedV3 ? legacySettingsKeys.settingsV3 : legacySettingsKeys.settingsV2;
        storage.removeItem(migratedVersionedKey);
        removedKeys.push(migratedVersionedKey);
      }
      return {
        settings: normalizeAppSettings(parsed),
        migrated: Boolean(legacyVersioned && !versioned),
        migratedKeys: legacyVersioned && !versioned
          ? [versionedV3 ? legacySettingsKeys.settingsV3 : legacySettingsKeys.settingsV2]
          : migratedKeys,
        removedKeys,
      };
    }
  }

  const settings = normalizeAppSettings(defaultAppSettings);
  const legacyTheme = storage.getItem(legacySettingsKeys.theme);
  if (legacyTheme !== null) {
    settings.app.theme = normalizeThemeId(legacyTheme);
    migratedKeys.push(legacySettingsKeys.theme);
  }
  const legacyMatchCount = readLegacyOptionValue(
    storage.getItem(legacySettingsKeys.ongoingMatchCount),
    ongoingMatchCountOptions,
  );
  if (legacyMatchCount !== undefined) {
    settings.ongoing.matchCount = clampOngoingMatchCount(legacyMatchCount);
    migratedKeys.push(legacySettingsKeys.ongoingMatchCount);
  }
  const legacyDetailCount = readLegacyOptionValue(
    storage.getItem(legacySettingsKeys.ongoingDetailCount),
    [10, 20, 30, 40],
  );
  if (legacyDetailCount !== undefined) {
    settings.ongoing.detailCount = clampOngoingDetailCount(legacyDetailCount);
    migratedKeys.push(legacySettingsKeys.ongoingDetailCount);
  }

  for (const key of [...removedSettingsKeys, ...migratedKeys]) {
    if (storage.getItem(key) !== null) {
      storage.removeItem(key);
      removedKeys.push(key);
    }
  }

  return { settings, migrated: true, migratedKeys, removedKeys };
}
