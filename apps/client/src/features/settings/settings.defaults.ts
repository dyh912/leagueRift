import { defaultThemeId, themes, type ThemeId } from "../../theme";
import {
  defaultOngoingAnalysisSettings,
  normalizeOngoingAnalysisSettings,
} from "../ongoing/ongoingSettings";
import {
  appSettingsVersion,
  type AppBehaviorSettings,
  type AppSettings,
  type MainWindowCloseStrategy,
  type MatchHistoryPageSize,
  type MatchHistorySettings,
  type NetworkSettings,
  type SettingsLanguage,
  type UpdateSettings,
  type VoiceSettings,
} from "./settings.types";

/** 带版本号设置结构的唯一存储键。 */
export const appSettingsStorageKey = "leaguerift:settings:v4";

export const closeStrategyOptions: Array<{
  id: MainWindowCloseStrategy;
  label: string;
  description: string;
}> = [
  { id: "tray", label: "最小化到托盘", description: "关闭主窗口后隐藏到系统托盘，LeagueRift 继续运行。" },
  { id: "quit", label: "直接退出", description: "关闭主窗口即结束 LeagueRift 进程。" },
  { id: "ask", label: "每次询问", description: "每次关闭主窗口时由你选择最小化或退出。" },
];

export const languageOptions: Array<{ id: SettingsLanguage; label: string; description: string }> = [
  { id: "zh-CN", label: "简体中文", description: "当前唯一完整翻译的语言。" },
];

export const historyModes = [
  { id: "all", label: "所有模式" }, { id: "solo", label: "单双排" }, { id: "flex", label: "灵活组排" },
  { id: "ranked", label: "全部排位" }, { id: "normal", label: "匹配" }, { id: "aram", label: "极地大乱斗" },
  { id: "arena", label: "斗魂竞技场" },
] as const;

export const matchHistoryPageSizeOptions: MatchHistoryPageSize[] = [20, 50, 100];

export const detailConcurrencyMin = 1;
export const detailConcurrencyMax = 8;
export const detailConcurrencyDefault = 4;

export const defaultAppBehaviorSettings: AppBehaviorSettings = {
  closeStrategy: "tray",
  language: "zh-CN",
  maskIdentity: false,
  theme: defaultThemeId,
};

export const defaultUpdateSettings: UpdateSettings = {
  autoCheck: true,
  autoDownload: false,
};

export const defaultMatchHistorySettings: MatchHistorySettings = {
  autoRefreshAfterGame: true,
  defaultMode: "all",
  pageSize: 20,
  loadFullDetailOnOpen: true,
  backgroundHydrate: true,
};

export const defaultNetworkSettings: NetworkSettings = {
  detailConcurrency: detailConcurrencyDefault,
};

export const voiceVolumeMin = 0;
export const voiceVolumeMax = 200;
export const voiceVolumeDefault = 100;

export const defaultVoiceSettings: VoiceSettings = {
  inputDeviceId: "",
  outputDeviceId: "",
  microphoneVolume: voiceVolumeDefault,
  speakerVolume: voiceVolumeDefault,
  noiseSuppression: true,
  echoCancellation: true,
};

export const defaultAppSettings: AppSettings = {
  version: appSettingsVersion,
  app: defaultAppBehaviorSettings,
  updates: defaultUpdateSettings,
  ongoing: defaultOngoingAnalysisSettings,
  matchHistory: defaultMatchHistorySettings,
  network: defaultNetworkSettings,
  voice: defaultVoiceSettings,
};

export function normalizeThemeId(value: unknown): ThemeId {
  const match = themes.find((theme) => theme.id === value);
  return match ? match.id : defaultThemeId;
}

export function normalizeCloseStrategy(value: unknown): MainWindowCloseStrategy {
  return closeStrategyOptions.some((option) => option.id === value)
    ? value as MainWindowCloseStrategy
    : defaultAppBehaviorSettings.closeStrategy;
}

export function normalizeSettingsLanguage(value: unknown): SettingsLanguage {
  return languageOptions.some((option) => option.id === value)
    ? value as SettingsLanguage
    : defaultAppBehaviorSettings.language;
}

export function normalizeMatchHistoryPageSize(value: unknown): MatchHistoryPageSize {
  const numeric = Number(value);
  return matchHistoryPageSizeOptions.find((option) => option === numeric)
    ?? defaultMatchHistorySettings.pageSize;
}

export function normalizeDetailConcurrency(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return detailConcurrencyDefault;
  return Math.max(detailConcurrencyMin, Math.min(detailConcurrencyMax, Math.trunc(numeric)));
}

export function normalizeAppBehaviorSettings(raw: unknown): AppBehaviorSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<AppBehaviorSettings>;
  return {
    maskIdentity: input.maskIdentity === true,
    closeStrategy: normalizeCloseStrategy(input.closeStrategy),
    language: normalizeSettingsLanguage(input.language),
    theme: normalizeThemeId(input.theme),
  };
}

export function normalizeUpdateSettings(raw: unknown): UpdateSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<UpdateSettings>;
  return {
    autoCheck: input.autoCheck !== false,
    autoDownload: input.autoDownload === true,
    lastKnownVersion: typeof input.lastKnownVersion === "string" ? input.lastKnownVersion : undefined,
    pendingVersion: typeof input.pendingVersion === "string" ? input.pendingVersion : undefined,
    pendingNotes: typeof input.pendingNotes === "string" ? input.pendingNotes : undefined,
  };
}

export function normalizeMatchHistorySettings(raw: unknown): MatchHistorySettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<MatchHistorySettings>;
  return {
    autoRefreshAfterGame: input.autoRefreshAfterGame !== false,
    defaultMode: historyModes.find(mode => mode.id === input.defaultMode)?.id ?? "all",
    pageSize: normalizeMatchHistoryPageSize(input.pageSize),
    loadFullDetailOnOpen: input.loadFullDetailOnOpen !== false,
    backgroundHydrate: input.backgroundHydrate !== false,
  };
}

export function normalizeNetworkSettings(raw: unknown): NetworkSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<NetworkSettings>;
  return {
    detailConcurrency: normalizeDetailConcurrency(input.detailConcurrency),
  };
}

export function normalizeVoiceSettings(raw: unknown): VoiceSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<VoiceSettings>;
  return {
    inputDeviceId: typeof input.inputDeviceId === "string" ? input.inputDeviceId : "",
    outputDeviceId: typeof input.outputDeviceId === "string" ? input.outputDeviceId : "",
    microphoneVolume: normalizeVoiceVolume(input.microphoneVolume),
    speakerVolume: normalizeVoiceVolume(input.speakerVolume),
    noiseSuppression: input.noiseSuppression !== false,
    echoCancellation: input.echoCancellation !== false,
  };
}

export function normalizeVoiceVolume(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return voiceVolumeDefault;
  return Math.max(voiceVolumeMin, Math.min(voiceVolumeMax, Math.round(numeric)));
}

export function normalizeAppSettings(raw: unknown): AppSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<AppSettings>;
  return {
    version: appSettingsVersion,
    app: normalizeAppBehaviorSettings(input.app),
    updates: normalizeUpdateSettings(input.updates),
    ongoing: normalizeOngoingAnalysisSettings(input.ongoing),
    matchHistory: normalizeMatchHistorySettings(input.matchHistory),
    network: normalizeNetworkSettings(input.network),
    voice: normalizeVoiceSettings(input.voice),
  };
}
