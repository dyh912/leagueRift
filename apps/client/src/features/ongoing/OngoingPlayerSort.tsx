import { normalizePlayerOrderBy, playerOrderOptions, type OngoingDisplaySettings } from "./OngoingReadOnlyModel";
import "./OngoingPlayerSort.css";

export function OngoingPlayerSort({ settings, onChange }: { settings: OngoingDisplaySettings; onChange?: (settings: OngoingDisplaySettings) => void }) {
  return <label className="ongoing-player-sort"><span>排序</span><select aria-label="玩家排序"
    value={normalizePlayerOrderBy(settings.orderBy)}
    onChange={(event) => onChange?.({ ...settings, orderBy: normalizePlayerOrderBy(event.target.value) })}>
    {playerOrderOptions.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
  </select></label>;
}
