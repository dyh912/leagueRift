import type { ThemeId } from "../../theme";
import type { OngoingAnalysisSettings } from "../ongoing/ongoingSettings";

/**
 * 带版本号的应用设置结构。
 *
 * 本结构仅保留真实运行时代码消费的配置项。凡是无法明确
 * 指出消费方的字段都不应出现在此：导航显示开关、主题特效
 * 开关以及运行时状态读数等配置因已无任何模块依赖，均已
 * 从当前结构中移除。
 */
export const appSettingsVersion = 4;

export type SettingsLanguage = "zh-CN";
export type MainWindowCloseStrategy = "tray" | "quit" | "ask";
export type MatchHistoryPageSize = 20 | 50 | 100;
export type UpdateCheckChannel = "stable";

export interface AppBehaviorSettings {
  closeStrategy: MainWindowCloseStrategy;
  maskIdentity?: boolean;
  language: SettingsLanguage;
  theme: ThemeId;
}

export interface UpdateSettings {
  autoCheck: boolean;
  autoDownload: boolean;
  lastKnownVersion?: string;
  pendingVersion?: string;
  pendingNotes?: string;
}

export interface MatchHistorySettings {
  /** 对局结束后自动刷新战绩历史列表。 */
  autoRefreshAfterGame: boolean;
  defaultMode?: "all" | "solo" | "flex" | "ranked" | "normal" | "aram" | "arena";
  /** 战绩历史列表每次增量加载的条数。 */
  pageSize: MatchHistoryPageSize;
  /** 打开战绩详情时预加载时间线；实时对局浮层仍保持按需加载。 */
  loadFullDetailOnOpen: boolean;
  /** 在后台持续补全本地历史战绩窗口，直至达到缓存上限。 */
  backgroundHydrate: boolean;
}

export interface NetworkSettings {
  /**
   * 仅用于实时打野分析的批处理并发度；运行时会将旧值上限钳制为 2。
   */
  detailConcurrency: number;
}

/**
 * 语音设备切换位于语音房内，但所选设备与音量属于用户设置：
 * 语音运行时在进房时读取这些配置，用户在房间内调整设备或
 * 音量滑块时也会将其回写保存。
 */
export interface VoiceSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  /** 取值范围 0 - 200，与语音运行时的音量刻度一致。 */
  microphoneVolume: number;
  /** 取值范围 0 - 200，与语音运行时的音量刻度一致。 */
  speakerVolume: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
}

export interface AppSettings {
  version: typeof appSettingsVersion;
  app: AppBehaviorSettings;
  updates: UpdateSettings;
  ongoing: OngoingAnalysisSettings;
  matchHistory: MatchHistorySettings;
  network: NetworkSettings;
  voice: VoiceSettings;
}

export type AppSettingsSection = keyof Omit<AppSettings, "version">;
