import { SettingsNotice, SettingsRow, SettingsSection, SettingsSwitch } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";
import "./PrivacySettingsPanel.css";

export function PrivacySettingsPanel({ settings, updateSection }: SettingsPanelContext) {
  return <div className="settings-panel-stack">
    <SettingsSection title="本机显示">
      <SettingsRow title="隐藏本机身份信息" description="遮挡侧栏和设置中的本人昵称与游戏账号。不会改变对局中的其他玩家显示。">
        <SettingsSwitch label="隐藏本机身份信息" checked={!!settings?.app.maskIdentity}
          onChange={(maskIdentity) => updateSection("app", { maskIdentity })}/>
      </SettingsRow>
    </SettingsSection>
    <SettingsNotice title="本地数据边界" tone="ok">LeagueRift 仅在本地读取英雄联盟客户端状态与战绩数据，不要求登录外部账号、不上传任何本机凭据或对局记录。</SettingsNotice>
  </div>;
}
