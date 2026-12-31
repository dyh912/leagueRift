import { UiSelect } from "../../../ui/UiSelect";
import { opggModeLabel } from "./opggModeResolver";
import { opggPositionLabel } from "./opggPositionResolver";
import type { OpggMetadataDto, OpggMode, OpggPosition, OpggRankingsRequest } from "./opggAssistant.types";
import { normalizeOpggMetadata } from "./opggMetadata";

const modes = ["ranked", "aram", "arena", "hextech_aram", "urf", "nexus_blitz"] as const;
const positions = ["top", "jungle", "mid", "adc", "support"] as const;

export function OpggFilterBar({ filters, position, metadata, modeLocked, onChange, onPositionChange }: {
  filters: OpggRankingsRequest;
  position: OpggPosition;
  metadata?: OpggMetadataDto;
  modeLocked: boolean;
  onChange: (filters: Partial<OpggRankingsRequest>) => void;
  onPositionChange: (position: OpggPosition) => void;
}) {
  const options = normalizeOpggMetadata(metadata);
  const { mode, tier, region, version } = filters;
  const versionOptions = [...new Set([...options.versions, ...(version ? [version] : [])])];
  return <div className="opgg-assistant-filter-bar">
    <div className="opgg-assistant-filter-field"><span>模式</span><UiSelect value={mode} ariaLabel="OP.GG 模式" disabled={modeLocked} options={modes.map((value) => ({ value, label: opggModeLabel(value) }))} onChange={(value) => onChange({ mode: value as OpggMode })}/></div>
    {mode === "ranked" && <div className="opgg-assistant-filter-field"><span>分路</span><UiSelect value={position} ariaLabel="OP.GG 分路" options={positions.map((value) => ({ value, label: opggPositionLabel(value) }))} onChange={(value) => onPositionChange(value as OpggPosition)} placeholder="请选择分路"/></div>}
    {mode !== "arena" && mode !== "hextech_aram" && <div className="opgg-assistant-filter-field"><span>段位</span><UiSelect value={tier} ariaLabel="OP.GG 统计段位" options={options.tiers.map((item) => ({ value: item.id, label: item.label }))} onChange={(value) => onChange({ tier: value as OpggRankingsRequest["tier"] })}/></div>}
    {mode !== "hextech_aram" && <>
      <div className="opgg-assistant-filter-field"><span>地区</span><UiSelect value={region} ariaLabel="OP.GG 数据地区" options={options.regions.map((item) => ({ value: item.id, label: item.label }))} onChange={(value) => onChange({ region: value as OpggRankingsRequest["region"] })}/></div>
      <div className="opgg-assistant-filter-field"><span>版本</span><UiSelect value={version ?? ""} ariaLabel="OP.GG 游戏版本" disabled={!versionOptions.length} options={[{ value: "", label: "自动（最新）" }, ...versionOptions.map((value) => ({ value, label: value }))]} onChange={(value) => onChange({ version: value || undefined })}/></div>
    </>}
  </div>;
}
