import type { JungleLane } from "./akariMap";
import { LANE_LABELS, LANES } from "./akariMap";

/** 地图点位与图例色块共用的三条分路配色。 */
export const JUNGLE_LANE_COLORS: Record<JungleLane, string> = {
  top: "rgb(220, 38, 38)",
  mid: "rgb(245, 158, 11)",
  bot: "rgb(37, 99, 235)",
};

const LANE_LABEL_COLOR: Record<JungleLane, string> = {
  top: "#dc2626",
  mid: "#d97706",
  bot: "#2563eb",
};

export function LaneBreakdown({ counts }: { counts: Record<JungleLane, number> }) {
  return <span className="jungle-lane-breakdown">
    {LANES.map((lane, index) => <span className="jungle-lane-breakdown-cell" key={lane}>
      {index > 0 && <span className="jungle-summary-bar">|</span>}
      <span className="jungle-lane-label" style={{ color: LANE_LABEL_COLOR[lane] }}>
        {LANE_LABELS[lane]} {counts[lane]}
      </span>
    </span>)}
  </span>;
}

/**
 * 移植“位置点”图例行：三个分路配色圆点后接文字标签，
 * 让玩家直观了解圆点代表分钟级位置采样点。
 */
export function PositionDotLegend() {
  return <div className="jungle-legend-row">
    <span className="jungle-legend-dot-grid" aria-hidden="true">
      {LANES.map((lane, index) => <i
        className="jungle-legend-dot"
        style={{
          backgroundColor: JUNGLE_LANE_COLORS[lane],
          gridColumn: index + 1,
        }}
        key={lane}
      />)}
    </span>
    <span className="jungle-legend-text">位置点</span>
  </div>;
}

/** 移植“击杀参与点”图例行：每条分路对应一个 × 符号。 */
export function KillMarkerLegend() {
  return <div className="jungle-legend-row">
    <span className="jungle-legend-kill-grid" aria-hidden="true">
      {LANES.map((lane) => <i className="jungle-legend-kill" style={{ color: JUNGLE_LANE_COLORS[lane] }} key={lane}>
        <span/><span/>
      </i>)}
    </span>
    <span className="jungle-legend-text">击杀参与点</span>
  </div>;
}

export function MapSemanticHint() {  return <div className="jungle-legend-hint">
    <span className="jungle-legend-hint-mark" aria-hidden="true">?</span>
    <span className="jungle-legend-text">图例说明</span>
    <span className="jungle-legend-hint-body">
      圆点表示前 14 分钟整分钟位置样本。叉号表示 14 分钟内击杀参与位置。小地图点位可能经过抽样，精确数值以分区权重为准。
    </span>
  </div>;
}
