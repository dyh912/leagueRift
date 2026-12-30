import { PreferencesPanel } from "./PreferencesPanel";
import { useState } from "react";
import { getMatchCacheRuntimeStats } from "../../../match-cache";
import { clearMatchDetailCache } from "../../../match-cache";
import { clearJungleAnalysisCache } from "../../matches/jungleAnalysisService";
import { SettingsActionRow, SettingsRow, SettingsSection, SettingsStatus } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";
import { GameAssetCacheSettings } from "./GameAssetCacheSettings";

export function StorageSettingsPanel({ onNotice }: SettingsPanelContext) {
  const [stats, setStats] = useState(getMatchCacheRuntimeStats);
  async function clearDetailsCache() {
    if (!window.confirm("确定清理本机单局详情缓存？正在浏览的页面会在下次打开时重新加载详情。")) return;
    clearMatchDetailCache();
    setStats(getMatchCacheRuntimeStats());
    onNotice("单局详情缓存已清理");
  }

  async function clearJungleCache() {
    if (!window.confirm("确定清理打野偏好分析缓存？后续会重新读取时间线生成分析。")) return;
    clearJungleAnalysisCache();
    onNotice("打野偏好分析缓存已清理");
  }

  return <div className="settings-panel-stack">
    <SettingsSection title="本机缓存">
      <SettingsRow title="战绩缓存概况" description={stats.coreEntries + " 条基础详情 · " + stats.detailEntries + " 条完整详情 · " + stats.timelineEntries + " 条时间线"}>
        <SettingsStatus>时间线内存 {(stats.timelineBytes / 1048576).toFixed(1)} MB</SettingsStatus>
      </SettingsRow>
      <GameAssetCacheSettings onNotice={onNotice}/>
      <SettingsActionRow title="单局详情缓存" description="清理后再次打开详情会重新读取。" actions={<button type="button" className="settings-danger-button" onClick={() => void clearDetailsCache()}>清理</button>}/>
      <SettingsActionRow title="打野偏好分析缓存" description="清理后下次查看打野偏好会重新计算。" actions={<button type="button" className="settings-danger-button" onClick={() => void clearJungleCache()}>清理</button>}/>
    </SettingsSection>
    <PreferencesPanel onNotice={onNotice}/>
  </div>;
}
