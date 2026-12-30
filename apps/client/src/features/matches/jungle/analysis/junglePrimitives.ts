import { JUNGLE_MAX_DETAIL_COUNT } from "../../jungleSampling";
import type { Camp, CampStart, Lane, PreferenceKind, Json } from "./types";

export const jungleFrameLimit = 14;
export const firstClearMinute = 1;
export const overallSampleLimit = JUNGLE_MAX_DETAIL_COUNT;
export const championSampleLimit = JUNGLE_MAX_DETAIL_COUNT;
export const killParticipationWeight = 5;
// Akari 会预加载 20 场对局详情；战绩摘要中的分路信息通常不完整，
// 因此最终的打野判定必须在加载完对局详情之后再执行。
export const blueSideCamps: Array<CampStart & { x: number; y: number }> = [
  { x: 3830, y: 7880, camp: "blue", side: "blue" },
  { x: 3800, y: 6440, camp: "wolves", side: "blue" },
  { x: 7760, y: 4010, camp: "red", side: "blue" },
  { x: 6970, y: 5460, camp: "raptors", side: "blue" },
];

export const redSideCamps: Array<CampStart & { x: number; y: number }> = [
  { x: 10990, y: 7000, camp: "blue", side: "red" },
  { x: 11020, y: 8440, camp: "wolves", side: "red" },
  { x: 7060, y: 10870, camp: "red", side: "red" },
  { x: 7850, y: 9420, camp: "raptors", side: "red" },
];

export const campLabels: Record<Camp, string> = {
  blue: "蓝buff",
  wolves: "三狼",
  red: "红buff",
  raptors: "F6",
};

export const laneLabels: Record<Lane, string> = {
  top: "上",
  mid: "中",
  bot: "下",
};

export const preferenceLabels: Record<PreferenceKind, string> = {
  top: "偏上",
  mid: "偏中",
  bot: "偏下",
  topMid: "偏中上",
  midBot: "偏中下",
  balanced: "均衡",
};

export function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

export function array(value: unknown): Json[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is Json => Boolean(entry && typeof entry === "object" && !Array.isArray(entry)))
    : [];
}

export function unknownArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}
