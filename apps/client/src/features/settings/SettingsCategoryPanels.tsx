import type { SettingsCategory } from "./settingsCategories";
import type { SettingsPanelContext } from "./settingsPanelContext";
import { AboutSettingsPanel } from "./panels/AboutSettingsPanel";
import { StorageSettingsPanel } from "./panels/StorageSettingsPanel";
import { AdvancedSettingsPanel } from "./panels/AdvancedSettingsPanel";
import { GeneralSettingsPanel } from "./panels/GeneralSettingsPanel";
import { MatchHistorySettingsPanel } from "./panels/MatchHistorySettingsPanel";
import { OngoingSettingsPanel } from "./panels/OngoingSettingsPanel";
import { PrivacySettingsPanel } from "./panels/PrivacySettingsPanel";

export function SettingsCategoryPanels({ activeCategory, ...context }: SettingsPanelContext & { activeCategory: SettingsCategory }) {
  switch (activeCategory) {
    case "general": return <GeneralSettingsPanel {...context}/>;
    case "ongoing": return <OngoingSettingsPanel {...context}/>;
    case "matches": return <MatchHistorySettingsPanel {...context}/>;
    case "privacy": return <PrivacySettingsPanel {...context}/>;
    case "storage": return <StorageSettingsPanel {...context}/>;
    case "advanced": return <AdvancedSettingsPanel {...context}/>;
    case "about": return <AboutSettingsPanel {...context}/>;
  }
}
