import { SettingsActionRow, SettingsRow, SettingsSection, SettingsStatus, SettingsRadioGroup } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";
import { SettingsDisclosure } from "../SettingsDisclosure";
import { HeroRankingDiagnostics } from "../../hero-ranking/HeroRankingDiagnostics";
import { PerformanceDiagnosticsPanel } from "./PerformanceDiagnosticsPanel";

export function AdvancedSettingsPanel({ settings, updateSection, client, localApiMessage, onConnect, desktop }: SettingsPanelContext) {
  const lcuConnected = !["unavailable", "offline", "launching"].includes(client.phase);

  return <div className="settings-panel-stack">
    <SettingsSection title="运行状态">
      <SettingsRow title="League Client" description={settings.app.maskIdentity ? "账号信息已隐藏" : client.accountName ? `${client.accountName} · ${client.region ?? ""}` : "等待本机客户端"}><SettingsStatus tone={lcuConnected ? "ok" : "warn"}>{lcuConnected ? "已连接" : "未连接"}</SettingsStatus></SettingsRow>
      {desktop && <SettingsActionRow title="本机服务" description={localApiMessage || "正在检测"} actions={<SettingsStatus tone={localApiMessage.includes("已连接") || localApiMessage.includes("已就绪") ? "ok" : "warn"}>{localApiMessage.includes("就绪") || localApiMessage.includes("已连接") ? "已就绪" : "待检测"}</SettingsStatus>}/>}
      {desktop && <SettingsActionRow title="重新检测客户端" description="刷新本机英雄联盟客户端的连接状态。" actions={<button type="button" className="settings-secondary-button" onClick={onConnect}>检测</button>}/>}
    </SettingsSection>
    <SettingsSection title="分析性能">
      <SettingsRow title="详情并发" description="打野分析每批同时读取的场次。游戏中仍受后台限速保护。">
        <SettingsRadioGroup name="detail-batch" value={String(Math.min(settings.network.detailConcurrency, 2))}
          options={[{ id: "1", label: "1 场 · 省流" }, { id: "2", label: "2 场 · 标准" }]}
          onChange={(value) => updateSection("network", { detailConcurrency: Number(value) })}/>
      </SettingsRow>
    </SettingsSection>
    <SettingsDisclosure title="连接与性能诊断" hint="WeGame、请求统计与设备状态">
      <HeroRankingDiagnostics/>
      <PerformanceDiagnosticsPanel lcuConnected={lcuConnected}/>
    </SettingsDisclosure>
  </div>;
}
