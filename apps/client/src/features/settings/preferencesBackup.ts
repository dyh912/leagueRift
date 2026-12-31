import { defaultAppSettings, normalizeAppSettings } from "./settings.defaults";
import type { AppSettings } from "./settings.types";

export const maxBackupBytes = 32 * 1024;

// 仅导出明确且已规范化的偏好项，绝不将运行时对象直接展开写入文件。
export function exportPreferences(source: AppSettings) {
  const { app, updates, ongoing, matchHistory, network, voice } = normalizeAppSettings(source);
  return {
    format: "leaguerift.preferences/v1",
    app: { theme: app.theme, closeStrategy: app.closeStrategy },
    updates: { autoCheck: updates.autoCheck, autoDownload: updates.autoDownload },
    ongoing: {
      enabled: ongoing.enabled, autoOpenPage: ongoing.autoOpenPage, matchCount: ongoing.matchCount,
      detailCount: ongoing.detailCount, queueScope: ongoing.queueScope, lobbyPrefetch: ongoing.lobbyPrefetch,
      cacheTtlMinutes: ongoing.cacheTtlMinutes, premadeMatchThreshold: ongoing.premadeMatchThreshold,
      opgg: { enabled: ongoing.opgg.enabled, autoFollowPick: ongoing.opgg.autoFollowPick,
        region: ongoing.opgg.region, tier: ongoing.opgg.tier, flashPosition: ongoing.opgg.flashPosition },
    },
    matchHistory: { pageSize: matchHistory.pageSize, defaultMode: matchHistory.defaultMode,
      loadFullDetailOnOpen: matchHistory.loadFullDetailOnOpen, backgroundHydrate: matchHistory.backgroundHydrate,
      autoRefreshAfterGame: matchHistory.autoRefreshAfterGame },
    network: { detailConcurrency: network.detailConcurrency },
    voice: { microphoneVolume: voice.microphoneVolume, speakerVolume: voice.speakerVolume,
      noiseSuppression: voice.noiseSuppression, echoCancellation: voice.echoCancellation },
  };
}

function sameValues(expected: unknown, actual: unknown): boolean {
  if (expected === actual) return true;
  if (!expected || !actual || typeof expected !== "object" || typeof actual !== "object" || Array.isArray(actual)) return false;
  return Object.keys(expected).length === Object.keys(actual).length && Object.entries(expected).every(([key, value]) =>
    Object.hasOwn(actual, key) && sameValues(value, (actual as Record<string, unknown>)[key]));
}

export function restorePreferences(text: string, current: AppSettings): AppSettings {
  if (text.length > maxBackupBytes) throw new Error("偏好文件过大");
  const raw: unknown = JSON.parse(text);
  const normalized = normalizeAppSettings(raw);
  const safe = exportPreferences(normalized);
  if (!sameValues(safe, raw)) throw new Error("文件格式、版本或设置值无效，请选择从设置页导出的偏好文件。");
  return normalizeAppSettings({
    ...current, app: { ...current.app, ...safe.app }, updates: { ...current.updates, ...safe.updates },
    ongoing: { ...safe.ongoing, opgg: { ...current.ongoing.opgg, ...safe.ongoing.opgg } },
    matchHistory: safe.matchHistory, network: safe.network, voice: { ...current.voice, ...safe.voice },
  });
}

export function resetPreferences(current: AppSettings) {
  return restorePreferences(JSON.stringify(exportPreferences(defaultAppSettings)), current);
}
