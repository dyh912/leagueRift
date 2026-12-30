// 召唤师峡谷几何坐标与分路辅助函数，移植自 LeagueAkari 1.5.0
// （`Mt` 与 `GankMap` 组件）。Akari 使用地图 11 的 14820 x 14881 边界映射时间轴坐标，
// 而非原始游戏数据中的 15000；
// 若使用 15000，会导致所有标记整体偏向右下方。

export const AKARI_MAP_ID = 11;
export const AKARI_MAP_MAX_X = 14820;
export const AKARI_MAP_MAX_Y = 14881;

export type JungleLane = "top" | "mid" | "bot";

export interface MapPositionLike {
  x: number;
  y: number;
}

export interface PixelPoint {
  left: number;
  top: number;
}

export const LANES: JungleLane[] = ["top", "mid", "bot"];

export const LANE_LABELS: Record<JungleLane, string> = {
  top: "上",
  mid: "中",
  bot: "下",
};

export function mapToPixels(
  x: number,
  y: number,
  width: number,
  height: number,
  mapId: number = AKARI_MAP_ID,
): PixelPoint {
  const [maxX, maxY] = mapBounds(mapId);
  const left = Math.min(width, Math.max(0, (x / maxX) * width));
  const top = Math.min(height, Math.max(0, height - (y / maxY) * height));
  return { left, top };
}

function mapBounds(mapId: number): [number, number] {
  if (mapId === AKARI_MAP_ID) return [AKARI_MAP_MAX_X, AKARI_MAP_MAX_Y];
  // Akari 仅内置地图 11 底图；其余地图回退到原始 15000 正方形坐标系，
  // 以保证标记落点仍处于合理位置。
  return [15000, 15000];
}

/** 在列表中按等间隔均匀抽样，对齐 Akari 的 `i()` 实现。 */
export function sampleEvenly<T>(items: T[], count: number): T[] {
  if (count >= items.length) return items;
  if (count <= 0) return [];
  if (count === 1) return [items[Math.floor((items.length - 1) / 2)]];
  return Array.from({ length: count }, (_, index) => {
    const sourceIndex = Math.round((index * (items.length - 1)) / (count - 1));
    return items[sourceIndex];
  });
}

export function groupByLane<T extends { lane: JungleLane }>(items: T[]): Record<JungleLane, T[]> {
  const grouped: Record<JungleLane, T[]> = { top: [], mid: [], bot: [] };
  for (const item of items) grouped[item.lane].push(item);
  return grouped;
}

/**
 * Akari 的分路均衡采样器：先为每条分路分配均等配额，再把余量分给剩余样本最多的分路，
 * 这样即使设了较小的上限，常去下路抓人的打野也依然能展示上/中路点位。
 */
export function balanceByLane<T extends { lane: JungleLane }>(items: T[], limit: number): T[] {
  const grouped = groupByLane(items);
  const present = LANES.filter((lane) => grouped[lane].length > 0);
  if (!present.length || limit <= 0) return [];
  const quota: Record<JungleLane, number> = { top: 0, mid: 0, bot: 0 };
  const perLane = limit >= present.length ? Math.floor(limit / present.length) : 0;
  for (const lane of present) quota[lane] = Math.min(perLane, grouped[lane].length);
  let remaining = limit - present.reduce((total, lane) => total + quota[lane], 0);
  while (remaining > 0) {
    const candidates = present
      .filter((lane) => quota[lane] < grouped[lane].length)
      .sort((left, right) =>
        grouped[right].length - quota[right] - (grouped[left].length - quota[left]) ||
        grouped[right].length - grouped[left].length);
    if (!candidates.length) break;
    for (const lane of candidates) {
      if (remaining <= 0) break;
      quota[lane] += 1;
      remaining -= 1;
    }
  }
  const picked = new Set<T>();
  for (const lane of present) {
    for (const item of sampleEvenly(grouped[lane], quota[lane])) picked.add(item);
  }
  return items.filter((item) => picked.has(item));
}

export function limitByLane<T extends { lane: JungleLane }>(
  items: T[],
  limit: number,
  balance: boolean,
): T[] {
  if (!Number.isFinite(limit) || items.length <= limit) return items;
  const size = Math.max(0, Math.floor(limit));
  return balance ? balanceByLane(items, size) : items.slice(0, size);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Akari 将权重计数上限截断为 999+，防止触发行宽度撑大。 */
export function weightLabel(value: number): string {
  const rounded = Math.round(value);
  return rounded > 999 ? "999+" : String(rounded);
}

export type JungleCamp = "blue" | "wolves" | "red" | "raptors";
export type JungleSide = "blue" | "red";

export const JUNGLE_CAMPS: JungleCamp[] = ["blue", "wolves", "red", "raptors"];

export const JUNGLE_CAMP_LABELS: Record<JungleCamp, string> = {
  blue: "蓝buff",
  wolves: "三狼",
  red: "红buff",
  raptors: "F6",
};

/**
 * 时间轴坐标系下的野怪营地坐标。“blue”阵营条目表示蓝方半区野怪；
 * 入侵红方野区时读取对应红方条目。
 */
export const JUNGLE_CAMP_POSITIONS: Record<JungleSide, Record<JungleCamp, MapPositionLike>> = {
  blue: {
    blue: { x: 3830, y: 7880 },
    wolves: { x: 3800, y: 6440 },
    red: { x: 7760, y: 4010 },
    raptors: { x: 6970, y: 5460 },
  },
  red: {
    blue: { x: 10990, y: 7000 },
    wolves: { x: 11020, y: 8440 },
    red: { x: 7060, y: 10870 },
    raptors: { x: 7850, y: 9420 },
  },
};

export function campPosition(side: JungleSide, camp: JungleCamp): MapPositionLike {
  return JUNGLE_CAMP_POSITIONS[side][camp];
}
