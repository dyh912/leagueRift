import type { OngoingDisplaySettings } from "../../ongoing/OngoingReadOnlyModel";
import { ongoingCacheTtlOptions, ongoingDetailCountMax, ongoingDetailCountOptions, ongoingMatchCountOptions, opggRegionOptions, opggTierOptions } from "../../ongoing/ongoingSettings";
import { SettingsRow, SettingsSection, SettingsSelect, SettingsStatus, SettingsStepper, SettingsSwitch, SettingsRadioGroup } from "../SettingsControls";
import type { SettingsPanelContext } from "../settingsPanelContext";

export function OngoingSettingsPanel({ settings, updateSection, ongoingDisplaySettings, onOngoingDisplaySettingsChange, onOpenTagManager }: SettingsPanelContext) {
  const ongoing = settings.ongoing;

  function updateDisplay(patch: Partial<OngoingDisplaySettings>) {
    onOngoingDisplaySettingsChange({ ...ongoingDisplaySettings, ...patch });
  }

  return <div className="settings-panel-stack">
    <SettingsSection eyebrow="对局行为" title="分析与筛选" description="按游戏阶段决定何时读取战绩、切换页面。">
      <SettingsRow title="启用对局分析" description="关闭后只显示对局身份，不请求近期战绩摘要。">
        <SettingsSwitch checked={ongoing.enabled} label="启用对局分析" onChange={(checked) => updateSection("ongoing", { enabled: checked })}/>
      </SettingsRow>
      <SettingsRow title="自动切换到对局页面" description="进入选人或游戏阶段后自动打开对局页，房间阶段不强制跳转。">
        <SettingsSwitch checked={ongoing.autoOpenPage} label="自动切换到对局页面" onChange={(checked) => updateSection("ongoing", { autoOpenPage: checked })}/>
      </SettingsRow>
      <SettingsRow title="房间阶段提前分析" description="自定义房间拿到玩家信息后先查询双方近期数据。">
        <SettingsSwitch disabled={!ongoing.enabled} checked={ongoing.lobbyPrefetch} label="房间阶段提前分析" onChange={(checked) => updateSection("ongoing", { lobbyPrefetch: checked })}/>
      </SettingsRow>
      <SettingsRow title="队列筛选偏好" description={ongoing.queueScope === "current" ? "只分析与当前对局队列一致的历史战绩。" : "分析读取到的全部近期模式。"}>
        <SettingsRadioGroup disabled={!ongoing.enabled} name="ongoing-queue-scope" value={ongoing.queueScope} options={[{ id: "all", label: "所有模式" }, { id: "current", label: "当前模式" }]} onChange={(value) => updateSection("ongoing", { queueScope: value })}/>
      </SettingsRow>
    </SettingsSection>

    <SettingsSection eyebrow="玩家卡片" title="显示内容" description="立即更新对局页中的玩家卡片。">
      <SettingsRow title="玩家标签" description="选择在玩家卡片上展示的标签和分组。">
        <div className="settings-control-row-actions">
          <SettingsSwitch checked={ongoingDisplaySettings.showTags} label="显示玩家标签" onChange={(checked) => updateDisplay({ showTags: checked })}/>
          <button type="button" className="settings-secondary-button" onClick={onOpenTagManager}>管理标签</button>
        </div>
      </SettingsRow>
      <SettingsRow title="显示常用英雄" description="关闭后玩家卡片不显示英雄池。">
        <SettingsSwitch checked={ongoingDisplaySettings.showChampionPool} label="显示常用英雄" onChange={(checked) => updateDisplay({ showChampionPool: checked })}/>
      </SettingsRow>
      <SettingsRow title="英雄数据来源" description="选择玩家卡片英雄池的数据来源。">
        <SettingsSelect value={ongoingDisplaySettings.championUsageMode} label="英雄数据来源" options={[{ id: "recent", label: "近期使用" }, { id: "mastery", label: "英雄熟练度" }, { id: "none", label: "不显示" }]} disabled={!ongoingDisplaySettings.showChampionPool} onChange={(value) => updateDisplay({ championUsageMode: value })}/>
      </SettingsRow>
      <SettingsRow title="打野偏好" description="可以为有打野历史的其他玩家按需查看。">
        <SettingsSelect value={ongoingDisplaySettings.jungleDisplay ?? "junglers"} label="打野偏好" options={[{ id: "junglers", label: "本局打野" }, { id: "all", label: "有打野战绩的玩家" }, { id: "none", label: "关闭" }]} onChange={(value) => updateDisplay({ jungleDisplay: value === "all" || value === "none" ? value : "junglers" })}/>
      </SettingsRow>
      <SettingsRow title="强化战绩条边界" description="在玩家卡片的近期战绩小条上显示更明确的边界。">
        <SettingsSwitch checked={ongoingDisplaySettings.showMatchHistoryItemBorder} label="强化战绩条边界" onChange={(checked) => updateDisplay({ showMatchHistoryItemBorder: checked })}/>
      </SettingsRow>
    </SettingsSection>

    <SettingsSection eyebrow="OP.GG 助手" title="英雄构筑数据" description="仅查询你选择的英雄，服务不可用时仍可使用对局速览。">
      <SettingsRow title="启用 OPGG 助手" description="在对局页显示 OP.GG 英雄统计、对线和构筑。">
        <SettingsSwitch checked={ongoing.opgg.enabled} label="启用 OPGG 助手" onChange={(checked) => updateSection("ongoing", { opgg: { ...ongoing.opgg, enabled: checked } })}/>
      </SettingsRow>
      <details className="settings-disclosure settings-opgg-choices">
        <summary><span><strong>推荐与自动应用</strong><small>{ongoing.opgg.autoFollowPick ? "自动跟随选人" : "手动加载"} · 符文、召唤师技能与装备</small></span><i aria-hidden="true">⌄</i></summary>
      <SettingsRow title="英雄选择时自动跟随" description="关闭后可以手动加载当前英雄推荐，自动应用也会暂停。">
        <SettingsSwitch disabled={!ongoing.opgg.enabled} checked={ongoing.opgg.autoFollowPick} label="英雄选择时自动跟随" onChange={(checked) => updateSection("ongoing", { opgg: { ...ongoing.opgg, autoFollowPick: checked } })}/>
      </SettingsRow>
      <SettingsRow title="默认数据地区" description="只影响 OP.GG 统计请求，不发送 LeagueRift 用户身份信息。">
        <SettingsSelect value={ongoing.opgg.region} label="默认数据地区" options={opggRegionOptions.map((option) => ({ id: option.id, label: option.label }))} onChange={(value) => updateSection("ongoing", { opgg: { ...ongoing.opgg, region: value as typeof ongoing.opgg.region } })}/>
      </SettingsRow>
      <SettingsRow title="默认统计段位" description="默认使用全部段位，页面内仍可临时切换。">
        <SettingsSelect value={ongoing.opgg.tier} label="默认统计段位" options={opggTierOptions.map((option) => ({ id: option.id, label: option.label }))} onChange={(value) => updateSection("ongoing", { opgg: { ...ongoing.opgg, tier: value as typeof ongoing.opgg.tier } })}/>
      </SettingsRow>
      <SettingsRow title="自动应用推荐符文" description="仅在英雄选择阶段数据加载完成后应用一次。">
        <SettingsSwitch disabled={!ongoing.opgg.enabled || !ongoing.opgg.autoFollowPick} checked={ongoing.opgg.autoApplyRunes} label="自动应用推荐符文" onChange={(checked) => updateSection("ongoing", { opgg: { ...ongoing.opgg, autoApplyRunes: checked } })}/>
      </SettingsRow>
      <SettingsRow title="自动应用召唤师技能" description="仅在英雄选择阶段数据加载完成后应用一次。">
        <SettingsSwitch disabled={!ongoing.opgg.enabled || !ongoing.opgg.autoFollowPick} checked={ongoing.opgg.autoApplySpells} label="自动应用召唤师技能" onChange={(checked) => updateSection("ongoing", { opgg: { ...ongoing.opgg, autoApplySpells: checked } })}/>
      </SettingsRow>
      <SettingsRow title="闪现位置" description="自动保留当前闪现所在的 D/F 位置。">
        <SettingsSelect disabled={!ongoing.opgg.enabled || !ongoing.opgg.autoFollowPick || !ongoing.opgg.autoApplySpells} value={ongoing.opgg.flashPosition} label="闪现位置" options={[{ id: "auto", label: "自动" }, { id: "d", label: "D 键" }, { id: "f", label: "F 键" }]} onChange={(value) => updateSection("ongoing", { opgg: { ...ongoing.opgg, flashPosition: value as typeof ongoing.opgg.flashPosition } })}/>
      </SettingsRow>
      <SettingsRow title="自动导入推荐装备" description="英雄选择阶段根据 OP.GG 推荐生成客户端装备方案。仅更新 LeagueRift 创建的装备方案，不修改用户自己的装备方案。">
        <SettingsSwitch disabled={!ongoing.opgg.enabled || !ongoing.opgg.autoFollowPick} checked={ongoing.opgg.autoApplyItems} label="自动导入推荐装备" onChange={(checked) => updateSection("ongoing", { opgg: { ...ongoing.opgg, autoApplyItems: checked } })}/>
      </SettingsRow>
      </details>
    </SettingsSection>

    <details className="settings-disclosure">
      <summary><span><strong>高级加载设置</strong><small>分析数量、详情数量和本机缓存时间</small></span><i aria-hidden="true">⌄</i></summary>
      <div className="settings-disclosure-body">
        <SettingsRow title="对局战绩分析数量" description="每名玩家用于近期表现摘要的战绩数量。">
          <SettingsStepper value={ongoing.matchCount} min={20} max={200} options={ongoingMatchCountOptions} label="对局战绩分析数量" suffix="场" onChange={(value) => updateSection("ongoing", { matchCount: value })}/>
        </SettingsRow>
        <SettingsRow title="推断开黑所需场次" description="同队共同对局达到该数量后标记为开黑。">
          <SettingsStepper value={ongoing.premadeMatchThreshold} min={2} max={20} options={[3, 5, 8, 10, 15, 20]} label="推断开黑所需场次" suffix="场" onChange={(value) => updateSection("ongoing", { premadeMatchThreshold: value })}/>
        </SettingsRow>
        <SettingsRow title="打野详情样本上限" description="对局中每名玩家用于打野分析的有效样本上限。">
          <SettingsStepper value={ongoing.detailCount} min={1} max={ongoingDetailCountMax} options={ongoingDetailCountOptions} label="打野详情样本上限" suffix="场" onChange={(value) => updateSection("ongoing", { detailCount: value })}/>
        </SettingsRow>
        <SettingsRow title="分析缓存时间" description="近期战绩摘要在本机的缓存有效期。">
          <SettingsSelect value={String(ongoing.cacheTtlMinutes)} label="分析缓存时间" options={ongoingCacheTtlOptions.map((minutes) => ({ id: String(minutes), label: minutes === 60 ? "1 小时" : `${minutes} 分钟` }))} onChange={(value) => updateSection("ongoing", { cacheTtlMinutes: Number(value) as 10 | 30 | 60 })}/>
        </SettingsRow>
      </div>
    </details>
    <SettingsStatus tone="muted">优先显示玩家信息，分析数据在后台分批加载。</SettingsStatus>
  </div>;
}
