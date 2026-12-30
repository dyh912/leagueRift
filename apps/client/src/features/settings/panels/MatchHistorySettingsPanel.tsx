import { SettingsRow, SettingsSection, SettingsSelect, SettingsSwitch, SettingsStatus } from "../SettingsControls";
import { historyModes, matchHistoryPageSizeOptions, normalizeMatchHistoryPageSize } from "../settings.defaults";
import type { SettingsPanelContext } from "../settingsPanelContext";

const pageSizeOptions = matchHistoryPageSizeOptions.map((size) => ({ id: String(size), label: `${size} 场` }));

export function MatchHistorySettingsPanel({ settings, updateSection }: SettingsPanelContext) {
  const matchHistory = settings.matchHistory;
  return <div className="settings-panel-stack">
    <SettingsSection eyebrow="战绩" title="列表与详情" description="选择每次加载的场数，以及何时补全对局数据。">
      <SettingsRow title="对局结束后自动刷新" description="游戏会话结束后刷新当前账号的战绩列表。">
        <SettingsSwitch checked={matchHistory.autoRefreshAfterGame} label="对局结束后自动刷新战绩" onChange={(checked) => updateSection("matchHistory", { autoRefreshAfterGame: checked })}/>
      </SettingsRow>
      <SettingsRow title="默认战绩模式" description="下次进入战绩页时使用，页面内仍可临时筛选。">
        <SettingsSelect value={matchHistory.defaultMode ?? "all"} options={[...historyModes]} label="默认战绩模式"
          onChange={defaultMode => updateSection("matchHistory", { defaultMode })}/>
      </SettingsRow>
      <SettingsRow title="每次加载数量" description="列表分页或增量加载的数量，不代表最大历史范围。">
        <SettingsSelect
          value={String(matchHistory.pageSize)}
          options={pageSizeOptions}
          label="每次加载数量"
          onChange={(value) => updateSection("matchHistory", { pageSize: normalizeMatchHistoryPageSize(value) })}
        />
      </SettingsRow>
      <SettingsRow title="打开详情时预载时间线" description="关闭后优先使用缓存，缺失时只读取基础详情。切到出装、事件等页面时再加载时间线。">
        <SettingsSwitch checked={matchHistory.loadFullDetailOnOpen} label="打开详情时预载时间线" onChange={(checked) => updateSection("matchHistory", { loadFullDetailOnOpen: checked })}/>
      </SettingsRow>
      <SettingsRow title="后台补全历史数据" description="空闲时继续补全历史窗口，不阻塞已经显示的列表。">
        <SettingsSwitch checked={matchHistory.backgroundHydrate} label="后台补全历史数据" onChange={(checked) => updateSection("matchHistory", { backgroundHydrate: checked })}/>
      </SettingsRow>
      <SettingsRow title="最大历史范围" description="按场数浏览最多 200 场，也可按日期筛选。">
        <SettingsStatus>最多 200 场</SettingsStatus>
      </SettingsRow>
    </SettingsSection>
  </div>;
}
