import type { GameClientState, LeagueSnapshot } from "@leaguerift/game-bridge";
import type { OngoingDisplaySettings } from "../ongoing/OngoingReadOnlyModel";
import type { AppSettings, AppSettingsSection } from "./settings.types";

/**
 * 所有设置分类面板共享的属性上下文。
 */
export interface SettingsPanelContext {
  settings: AppSettings;
  updateSection: <K extends AppSettingsSection>(
    section: K,
    patch: Partial<AppSettings[K]>,
  ) => void;
  desktop: boolean;
  client: GameClientState;
  league?: LeagueSnapshot;
  localApiMessage: string;
  ongoingDisplaySettings: OngoingDisplaySettings;
  onNotice: (message: string) => void;
  onConnect: () => void;
  onOngoingDisplaySettingsChange: (settings: OngoingDisplaySettings) => void;
  onOpenTagManager: () => void;
}
