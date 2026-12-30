import type { JunglePreferenceData } from "../JunglePreferenceViewModel";
import {
  junglePreferenceClass,
  junglePreferenceShortText,
} from "../JunglePreferenceViewModel";
import { weightLabel } from "./akariMap";

/**
 * 移植自 Akari 的 `MapPreferenceSummary`：首行展示已分析场次与简短偏好标签，
 * 下方展示“区域权重”标题及三条分路的权重数值。
 */
export function MapPreferenceSummary({ data }: { data: JunglePreferenceData }) {
  const preference = data.mapPreference;
  return <div className="jungle-summary">
    <div className="jungle-summary-title">地图偏好</div>
    <div className="jungle-summary-body">
      <div className="jungle-summary-row">
        <span className="jungle-summary-strong">分析 {data.sampleCount} 场</span>
        <span className="jungle-summary-dot">·</span>
        <span className={junglePreferenceClass(preference.kind)}>
          {junglePreferenceShortText(preference.kind, preference.percentage)}
        </span>
      </div>
      <div className="jungle-summary-row">
        <span className="jungle-summary-muted">区域权重</span>
        <span className="lane-top">上 {weightLabel(data.laneWeights.top)}</span>
        <span className="jungle-summary-bar">|</span>
        <span className="lane-mid">中 {weightLabel(data.laneWeights.mid)}</span>
        <span className="jungle-summary-bar">|</span>
        <span className="lane-bot">下 {weightLabel(data.laneWeights.bot)}</span>
      </div>
    </div>
  </div>;
}
