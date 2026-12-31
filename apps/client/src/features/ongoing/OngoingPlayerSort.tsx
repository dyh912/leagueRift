import { normalizePlayerOrderBy, playerOrderOptions, type OngoingDisplaySettings } from "./OngoingReadOnlyModel";
import { UiSelect } from "../../ui/UiSelect";
import "./OngoingPlayerSort.css";

export function OngoingPlayerSort({ settings, onChange }: { settings: OngoingDisplaySettings; onChange?: (settings: OngoingDisplaySettings) => void }) {
  return <label className="ongoing-player-sort"><span>排序</span><UiSelect
    ariaLabel="玩家排序"
    value={normalizePlayerOrderBy(settings.orderBy)}
    options={playerOrderOptions.map(({ id, label }) => ({ value: id, label }))}
    onChange={(value) => onChange?.({ ...settings, orderBy: normalizePlayerOrderBy(value) })}
  /></label>;
}
