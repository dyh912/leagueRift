import { useMemo } from "react";
import { JungleMapImage, jungleAsset } from "./JungleMapImage";
import type { CSSProperties } from "react";
import {
  LANES,
  type JungleLane,
  type MapPositionLike,
  clamp,
  limitByLane,
  mapToPixels,
} from "./akariMap";

export interface LanePoint extends MapPositionLike {
  lane: JungleLane;
}

const DOT_LANE_COLORS: Record<JungleLane, string> = {
  top: "rgba(220, 38, 38, 0.65)",
  mid: "rgba(245, 158, 11, 0.70)",
  bot: "rgba(37, 99, 235, 0.65)",
};

const HEATMAP_LANE_COLORS: Record<JungleLane, string> = {
  top: "rgb(220, 38, 38)",
  mid: "rgb(245, 158, 11)",
  bot: "rgb(37, 99, 235)",
};

const HEATMAP_CELL_COLORS: Record<JungleLane, string> = {
  top: "rgb(248, 113, 113)",
  mid: "rgb(250, 204, 21)",
  bot: "rgb(96, 165, 250)",
};

const POSITION_WEIGHT = 1;
const KILL_WEIGHT = 5;

interface HeatmapCell {
  weight: number;
  leftSum: number;
  topSum: number;
  laneWeights: Record<JungleLane, number>;
}

interface HeatmapDot {
  key: string;
  left: number;
  top: number;
  lane: JungleLane;
  size: number;
  opacity: number;
  intensity: number;
}

export interface GankMapProps {
  positionPoints?: LanePoint[];
  killPoints?: LanePoint[];
  size: number;
  positionLimit?: number;
  killLimit?: number;
  balanceByLane?: boolean;
  showSideFill?: boolean;
  heatmap?: boolean;
  heatmapGridSize?: number;
  heatmapCellLimit?: number;
  className?: string;
}

function dominantLane(cell: HeatmapCell): JungleLane {
  return LANES.reduce(
    (best, lane) => (cell.laneWeights[lane] > cell.laneWeights[best] ? lane : best),
    LANES[0],
  );
}

export function buildHeatmap(
  positionPoints: LanePoint[],
  killPoints: LanePoint[],
  size: number,
  gridSize: number,
  cellLimit: number,
): HeatmapDot[] {
  const grid = Math.max(1, Math.floor(gridSize));
  const cells = new Map<string, HeatmapCell>();
  const add = (point: LanePoint, weight: number) => {
    const { left, top } = mapToPixels(point.x, point.y, size, size);
    const column = clamp(Math.floor((left / size) * grid), 0, grid - 1);
    const row = clamp(Math.floor((top / size) * grid), 0, grid - 1);
    const key = `${column}:${row}`;
    const cell = cells.get(key) ?? {
      weight: 0,
      leftSum: 0,
      topSum: 0,
      laneWeights: { top: 0, mid: 0, bot: 0 },
    };
    cell.weight += weight;
    cell.leftSum += left * weight;
    cell.topSum += top * weight;
    cell.laneWeights[point.lane] += weight;
    cells.set(key, cell);
  };
  for (const point of positionPoints) add(point, POSITION_WEIGHT);
  for (const point of killPoints) add(point, KILL_WEIGHT);

  const ranked = [...cells.entries()].sort((left, right) => right[1].weight - left[1].weight);
  const visible = Number.isFinite(cellLimit)
    ? ranked.slice(0, Math.max(0, Math.floor(cellLimit)))
    : ranked;
  const maxWeight = ranked[0]?.[1].weight ?? 0;
  if (maxWeight <= 0) return [];
  const cellSize = size / grid;
  return visible
    .map(([key, cell]) => {
      const intensity = cell.weight / maxWeight;
      return {
        key,
        left: cell.leftSum / cell.weight,
        top: cell.topSum / cell.weight,
        lane: dominantLane(cell),
        size: clamp(cellSize * (0.45 + intensity * 0.9), 3, 8),
        opacity: 0.28 + intensity * 0.5,
        intensity,
      };
    })
    // 先渲染低热区单元格，使高热区叠加在最上层。
    .sort((left, right) => left.intensity - right.intensity);
}

/**
 * 移植自 Akari 的 `GankMap`。两种模式共用同一地图底图：
 * 48px 触发行使用高密度热力图，浮层内的 140px 地图使用圆点/× 散点图。
 */
export function GankMap({
  positionPoints = [],
  killPoints = [],
  size,
  positionLimit = Number.POSITIVE_INFINITY,
  killLimit,
  balanceByLane: balance = false,
  showSideFill = false,
  heatmap = false,
  heatmapGridSize = 7,
  heatmapCellLimit = 14,
  className = "",
}: GankMapProps) {
  const limitedPositions = useMemo(
    () => limitByLane(positionPoints, positionLimit, balance),
    [positionPoints, positionLimit, balance],
  );
  const limitedKills = useMemo(
    () => limitByLane(killPoints, killLimit ?? positionLimit, balance),
    [killPoints, killLimit, positionLimit, balance],
  );
  const positionDots = useMemo(
    () => limitedPositions.map((point) => ({ ...mapToPixels(point.x, point.y, size, size), lane: point.lane })),
    [limitedPositions, size],
  );
  const killDots = useMemo(
    () => limitedKills.map((point) => ({ ...mapToPixels(point.x, point.y, size, size), lane: point.lane })),
    [limitedKills, size],
  );
  const heatmapDots = useMemo(
    () => (heatmap ? buildHeatmap(positionPoints, killPoints, size, heatmapGridSize, heatmapCellLimit) : []),
    [heatmap, positionPoints, killPoints, size, heatmapGridSize, heatmapCellLimit],
  );

  return <div
    className={`jungle-gank-map ${className}`.trim()}
    style={{ width: `${size}px`, height: `${size}px` }}
  >
    <JungleMapImage className="jungle-gank-map-bg"/>
    <svg className="jungle-gank-map-overlay" viewBox="0 0 100 100" aria-hidden="true">
      {showSideFill && <polygon points="0,0 100,100 0,100" fill="rgba(60,140,255,0.08)"/>}
      {showSideFill && <polygon points="0,0 100,100 100,0" fill="rgba(255,60,60,0.08)"/>}
      <line
        x1="0"
        y1="0"
        x2="100"
        y2="100"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth={showSideFill ? 0.8 : 1}
        strokeDasharray="4,3"
      />
    </svg>

    {heatmap
      ? <div className="jungle-gank-heatmap">
        {heatmapDots.map((dot) => {
          const style: CSSProperties = {
            left: `${dot.left}px`,
            top: `${dot.top}px`,
            width: `${dot.size}px`,
            height: `${dot.size}px`,
            opacity: dot.opacity,
            backgroundColor: HEATMAP_CELL_COLORS[dot.lane],
          };
          return <div className="jungle-gank-heat-cell" style={style} key={dot.key}/>;
        })}
      </div>
      : <>
        {positionDots.map((dot, index) => <img
          className="jungle-gank-position-dot"
          src={jungleAsset(`markers/gank-${dot.lane}-dot.svg`)} alt=""
          style={{
            left: `${dot.left}px`,
            top: `${dot.top}px`,
            backgroundColor: DOT_LANE_COLORS[dot.lane],
          }}
          key={`position-${index}`}
        />)}
        {killDots.map((dot, index) => <div
          className="jungle-gank-kill-marker"
          style={{ left: `${dot.left}px`, top: `${dot.top}px` }}
          key={`kill-${index}`}
        >
          <span style={{ backgroundColor: HEATMAP_LANE_COLORS[dot.lane] }}/>
          <span style={{ backgroundColor: HEATMAP_LANE_COLORS[dot.lane] }}/>
        </div>)}
      </>}
  </div>;
}
