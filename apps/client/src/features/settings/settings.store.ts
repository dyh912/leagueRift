import { useSyncExternalStore } from "react";
import {
  appSettingsStorageKey,
  defaultAppSettings,
  normalizeAppSettings,
} from "./settings.defaults";
import { migrateStoredSettings } from "./settings.migrations";
import type { AppSettings, AppSettingsSection } from "./settings.types";

type Listener = () => void;

const listeners = new Set<Listener>();
let state: AppSettings = defaultAppSettings;
let hydrated = false;

function browserStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function persist(next: AppSettings) {
  const storage = browserStorage();
  if (!storage) return;
  try {
    storage.setItem(appSettingsStorageKey, JSON.stringify(next));
  } catch {
    // 设置持久化按尽力原则处理：配额已满或存储不可用不得影响应用运行。
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function hydrate(): AppSettings {
  if (hydrated) return state;
  hydrated = true;
  const storage = browserStorage();
  if (!storage) {
    state = normalizeAppSettings(defaultAppSettings);
    return state;
  }
  const result = migrateStoredSettings(storage);
  state = result.settings;
  if (result.migrated || result.removedKeys.length) persist(state);
  return state;
}

export function getAppSettings(): AppSettings {
  return hydrate();
}

export function subscribeAppSettings(listener: Listener): () => void {
  hydrate();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function replaceAppSettings(next: unknown): AppSettings {
  state = normalizeAppSettings(next);
  hydrated = true;
  persist(state);
  emit();
  return state;
}

export function updateAppSettingsSection<K extends AppSettingsSection>(
  section: K,
  patch: Partial<AppSettings[K]>,
): AppSettings {
  const current = hydrate();
  const merged = {
    ...current,
    [section]: { ...current[section], ...patch },
  };
  return replaceAppSettings(merged);
}

export function resetAppSettings(): AppSettings {
  return replaceAppSettings(defaultAppSettings);
}

/** 带版本号设置存储的 React 订阅绑定。 */
export function useAppSettings(): AppSettings {
  return useSyncExternalStore(subscribeAppSettings, getAppSettings, getAppSettings);
}

/** 测试辅助函数：强制从当前存储实现重新水合设置状态。 */
export function resetAppSettingsCacheForTests() {
  hydrated = false;
  state = defaultAppSettings;
  listeners.clear();
}
