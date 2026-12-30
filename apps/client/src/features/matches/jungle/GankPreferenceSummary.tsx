import type { JunglePreferenceData } from "../JunglePreferenceViewModel";
import { GankMap } from "./GankMap";
import { KillMarkerLegend, MapSemanticHint, PositionDotLegend } from "./JungleMapLegend";

const MAP_SIZE = 140;
const POSITION_LIMIT = 54;
const KILL_LIMIT = 100;

/**
 * 移植自 Akari 的 `GankPreferenceSummary`：展示带分钟位置圆点与击杀参与 × 标记的 140px 地图，
 * 并按分路均衡采样使偏下打野也能呈现其他分路，右侧附带两行图例与图例说明提示。
 */
export function GankPreferenceSummary({ data }: { data: JunglePreferenceData }) {
  return <div className="jungle-pref-summary">
    <GankMap
      positionPoints={data.maps.minuteSamples}
      killPoints={data.maps.gankSamples}
      size={MAP_SIZE}
      positionLimit={POSITION_LIMIT}
      killLimit={KILL_LIMIT}
      balanceByLane
      showSideFill
      className="jungle-pref-map"
    />
    <div className="jungle-pref-legend">
      <PositionDotLegend/>
      <KillMarkerLegend/>
      <MapSemanticHint/>
    </div>
  </div>;
}
