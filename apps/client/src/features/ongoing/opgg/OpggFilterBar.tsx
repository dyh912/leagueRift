import { UiSelect } from "../../../ui/UiSelect";
import { opggModeLabel } from "./opggModeResolver";
import { opggPositionLabel } from "./opggPositionResolver";
import type { OpggMode, OpggPosition, OpggRegion, OpggTier } from "./opggAssistant.types";
import { normalizeOpggMetadata } from "./opggMetadata";
import type { OpggMetadataDto } from "./opggAssistant.types";

const positions: Array<{ value: OpggPosition; label: string }> = [
  { value: "top", label: "上路" },
  { value: "jungle", label: "打野" },
  { value: "mid", label: "中路" },
  { value: "adc", label: "下路" },
  { value: "support", label: "辅助" },
];

export function OpggFilterBar({
  mode,
  position,
  region,
  tier,
  version,
  metadata,
  onPositionChange,
  onRegionChange,
  onTierChange,
}: {
  mode?: OpggMode;
  position?: OpggPosition;
  region: OpggRegion;
  tier: OpggTier;
  version?: string;
  metadata?: OpggMetadataDto;
  onPositionChange: (position: OpggPosition) => void;
  onRegionChange: (region: OpggRegion) => void;
  onTierChange: (tier: OpggTier) => void;
}) {
  const options = normalizeOpggMetadata(metadata);
  return <div className="opgg-assistant-filter-bar">
    <label><span>模式</span><UiSelect value={mode ?? ""} ariaLabel="OP.GG 模式" disabled options={mode ? [{ value: mode, label: opggModeLabel(mode) }] : [{ value: "", label: "未识别" }]} onChange={() => undefined}/></label>
    {mode === "ranked" && <label><span>分路</span><UiSelect value={position ?? ""} ariaLabel="OP.GG 分路" options={positions.map((item) => ({ value: item.value, label: item.label }))} onChange={(value) => onPositionChange(value as OpggPosition)} placeholder="手动选择分路"/></label>}
    {mode !== "hextech_aram" && <label><span>段位</span><UiSelect value={tier} ariaLabel="OP.GG 统计段位" options={options.tiers.map((item) => ({ value: item.id, label: item.label }))} onChange={(value) => onTierChange(value as OpggTier)}/></label>}
    {mode !== "hextech_aram" && <label><span>地区</span><UiSelect value={region} ariaLabel="OP.GG 数据地区" options={options.regions.map((item) => ({ value: item.id, label: item.label }))} onChange={(value) => onRegionChange(value as OpggRegion)}/></label>}
    <div className="opgg-assistant-filter-version"><span>版本</span><strong>{version === "source-unversioned" ? "数据源未提供" : version ?? options.versions[0] ?? "自动"}</strong></div>
    {mode === "ranked" && <span className="opgg-assistant-filter-position-hint">{position && position !== "none" ? opggPositionLabel(position) : "当前分路未知，请手动选择"}</span>}
  </div>;
}
