import { themes, type ThemeId } from "../../../theme";
import { UpdateSettingsPanel } from "../../update/UpdateSettingsPanel";
import { closeStrategyOptions } from "../settings.defaults";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsStatus } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";

export function GeneralSettingsPanel({ settings, updateSection, desktop }: SettingsPanelContext) {
  return <div className="settings-panel-stack">
    <SettingsSection title="外观">
      <SettingsRow title="主题" stacked>
        <div className="settings-theme-options">
          {themes.map((option) => <button
            type="button"
            className={settings.app.theme === option.id ? "settings-theme-option active" : "settings-theme-option"}
            onClick={() => updateSection("app", { theme: option.id as ThemeId })}
            aria-pressed={settings.app.theme === option.id}
            key={option.id}
          >
            <span className="settings-theme-swatch" aria-hidden="true" style={{ background: "radial-gradient(ellipse at 25% 115%, " + option.colors[2] + ", transparent 60%), linear-gradient(125deg," + option.colors[0] + " 18%, " + option.colors[1] + " 110%)" }}/>
            <span className="settings-theme-copy"><strong>{option.name}</strong><small>{option.description}</small></span>
            <em>{settings.app.theme === option.id ? "✓ 已选" : "切换"}</em>
          </button>)}
        </div>
      </SettingsRow>
      <SettingsRow title="界面语言">
        <SettingsStatus>简体中文</SettingsStatus>
      </SettingsRow>
    </SettingsSection>

    {desktop && <SettingsSection title="窗口行为">
      <SettingsRow title="关闭主窗口时" description={closeStrategyOptions.find(option => option.id === settings.app.closeStrategy)?.description}>
        <SettingsSelect
          value={settings.app.closeStrategy}
          label="主窗口关闭策略"
          options={closeStrategyOptions.map((option) => ({ id: option.id, label: option.label }))}
          onChange={(value) => {
            updateSection("app", { closeStrategy: value });
          }}
        />
      </SettingsRow>
    </SettingsSection>}

    <UpdateSettingsPanel/>
  </div>;
}
