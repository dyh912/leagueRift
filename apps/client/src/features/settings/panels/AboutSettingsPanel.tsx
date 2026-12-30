import packageJson from "../../../../package.json";
import { LeagueRiftIcon } from "../../../ui/LeagueRiftIcon";
import { themeName } from "../../../theme";
import { SettingsRow, SettingsSection, SettingsStatus } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";

export function AboutSettingsPanel({ desktop, client, settings }: SettingsPanelContext) {
  const phase = new Map<string, string>([
    ["ready", "已就绪"], ["lobby", "房间中"], ["matchmaking", "匹配中"], ["ready-check", "等待接受"],
    ["champ-select", "英雄选择"], ["game-start", "正在加载"], ["in-game", "游戏中"],
    ["end-of-game", "结算中"], ["launching", "启动中"],
  ]).get(client.phase) ?? "未连接";
  const currentThemeName = themeName(settings.app.theme);
  return <div className="settings-panel-stack">
    <section className="settings-about-hero">
      <img className="settings-about-logo" src="/leaguerift-icon.png" alt="LeagueRift"/>
      <div><span className="settings-modal-kicker">LEAGUERIFT</span><h3>LeagueRift</h3><p>面向英雄联盟玩家的免费开源本地桌面助手。</p></div>
      <LeagueRiftIcon name="about" size={22}/>
    </section>
    <SettingsSection eyebrow="关于" title="版本与运行环境">
      <SettingsRow title="当前版本" description="客户端产品版本。"><SettingsStatus tone="ok">v{packageJson.version}</SettingsStatus></SettingsRow>
      <SettingsRow title="运行环境" description={desktop ? "桌面桥接已启用" : "浏览器模式"}><SettingsStatus tone={desktop ? "ok" : "muted"}>{desktop ? "桌面" : "网页"}</SettingsStatus></SettingsRow>
      <SettingsRow title="客户端阶段" description="英雄联盟客户端当前状态"><SettingsStatus tone={client.phase === "ready" ? "ok" : "muted"}>{phase}</SettingsStatus></SettingsRow>
      <SettingsRow title="当前主题" description={currentThemeName}><SettingsStatus tone="muted">已应用</SettingsStatus></SettingsRow>
      <SettingsRow title="构建信息" description="当前应用环境"><SettingsStatus>{import.meta.env.DEV ? "开发版" : "正式版"}</SettingsStatus></SettingsRow>
    </SettingsSection>
    <p className="settings-about-footnote">LeagueRift · MIT License · Copyright © LeagueRift contributors</p>
  </div>;
}
