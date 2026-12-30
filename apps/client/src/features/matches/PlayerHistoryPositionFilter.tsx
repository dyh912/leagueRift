import { UiSelect } from "../../ui/UiSelect";
import { laneOptions } from "../ongoing/OngoingReadOnlyModel";

export function PlayerHistoryPositionFilter({ value, onChange }: { value?: string; onChange: (position?: string) => void }) {
  return <label className="match-mode-select"><span>按位置查看</span><UiSelect
    value={value ?? "ALL"} ariaLabel="按位置查看战绩"
    options={laneOptions.map(({ id, label }) => ({ value: id, label }))}
    onChange={(position) => onChange(position === "ALL" ? undefined : position)}/></label>;
}
