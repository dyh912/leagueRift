export type JungleChampionTabsMode = "current" | "all";
export type JungleChampionTabKey = `champion:${number}`;
export type JunglePreferenceTabKey = "thisGame" | "hero" | "overall" | JungleChampionTabKey;
export type JunglePreferenceTone = "top" | "mid" | "bot" | "balanced";

export function championTabKey(championId: number): JungleChampionTabKey {
  return `champion:${championId}`;
}

export function championIdFromTabKey(key: JunglePreferenceTabKey): number | null {
  if (!key.startsWith("champion:")) return null;
  const parsed = Number(key.slice("champion:".length));
  return Number.isFinite(parsed) ? parsed : null;
}
export type JungleObjectiveTextMode = "single" | "average";
export type JunglePreferenceKind = "top" | "mid" | "bot" | "topMid" | "midBot" | "balanced";
export type JungleMapLane = "top" | "mid" | "bot";
export type JungleMapPointKind = "route" | "gank" | "ownStart" | "invadeStart" | "level3Kill" | "level4Kill";
export type JungleObjectiveIconKey =
  | "dragon"
  | "solo-dragon"
  | "voidgrub"
  | "herald"
  | "baron";

export interface JunglePreferenceViewModel {
  player: {
    puuid: string;
    name: string;
    championId: number;
    championName: string;
    teamId?: 100 | 200;
  };
  tabs: JunglePreferenceTab[];
  activeTabKey: JunglePreferenceTabKey;
  loading: boolean;
  error?: string;
  diagnostics?: import("./jungleAnalysisRuntime").JungleAnalysisDiagnostics;
}

export interface JunglePreferenceTab {
  key: JunglePreferenceTabKey;
  label: string;
  sampleCount: number;
  loading: boolean;
  objectiveTextMode: JungleObjectiveTextMode;
  data: JunglePreferenceData | null;
  /** 设置在分英雄标签页上，供标签栏渲染对应英雄图标。 */
  championId?: number;
}

export interface JunglePreferenceData {
  sampleCount: number;
  sampleLabel: string;
  mapPreference: {
    topWeight: number;
    midWeight: number;
    botWeight: number;
    kind: JunglePreferenceKind;
    text: string;
    percentage: number | null;
  };
  objectives: {
    firstDragonRate: number | null;
    soloDragonRate: number | null;
    avgDragons: number | null;
    avgVoidgrubs: number | null;
    avgHeralds: number | null;
    avgBarons: number | null;
    avgFirstDragonTime: number | null;
    avgFirstVoidgrubTime: number | null;
    avgFirstHeraldTime: number | null;
    avgFirstBaronTime: number | null;
  };
  firstClear: {
    blueSide: FirstClearSideSummary | null;
    redSide: FirstClearSideSummary | null;
  };
  earlyGank: {
    overall: EarlyGankSideSummary;
    blueSide: EarlyGankSideSummary | null;
    redSide: EarlyGankSideSummary | null;
  };
  maps: {
    routePoints: JungleMapPoint[];
    startCampPoints: JungleMapPoint[];
    level3KillPoints: JungleMapPoint[];
    level4KillPoints: JungleMapPoint[];
    /** 带分路标记的原始采样点，供 Akari 风格 GankMap 直接绘制。 */
    minuteSamples: JungleMapSample[];
    gankSamples: JungleMapSample[];
    level3Samples: JungleMapSample[];
    level4Samples: JungleMapSample[];
  };
  /** 各阵营野怪营地计数，用于野怪圆点悬浮明细弹窗。 */
  firstClearDetail: {
    blue: JungleFirstClearSideDetail | null;
    red: JungleFirstClearSideDetail | null;
  };
  earlyGankDetail: {
    blue: JungleEarlyGankSideDetail | null;
    red: JungleEarlyGankSideDetail | null;
  };
  laneWeights: JungleLaneWeights;
  description: string;
  description2: string;
}

export interface JungleMapSample {
  x: number;
  y: number;
  lane: JungleMapLane;
}

export interface JungleLaneWeights {
  top: number;
  mid: number;
  bot: number;
}

export interface JungleCampCounts {
  blue: number;
  wolves: number;
  red: number;
  raptors: number;
}

export interface JungleFirstClearSideDetail {
  side: "blue" | "red";
  games: number;
  own: JungleCampCounts;
  invade: JungleCampCounts;
}

export interface JungleEarlyGankSideDetail {
  side: "blue" | "red";
  games: number;
  level3: number;
  level4: number;
}

export interface FirstClearSideSummary {
  side: "blue" | "red";
  label: string;
  games: number;
  ownRate: number | null;
  invadeRate: number | null;
  ownText: string;
  invadeText: string;
}

export interface EarlyGankSideSummary {
  key: "overall" | "blueSide" | "redSide";
  label: string;
  games: number;
  level3Rate: number | null;
  level4Rate: number | null;
  level3Text: string;
  level4Text: string;
}

export interface JungleMapPoint {
  id: string;
  x: number;
  y: number;
  lane?: JungleMapLane;
  kind: JungleMapPointKind;
  title: string;
  label?: string;
}

export interface JungleObjectiveMetricView {
  key: string;
  icon: JungleObjectiveIconKey;
  label: string;
  value: string;
  firstTime?: string;
}

export interface JungleFirstClearSideView {
  side: "blue" | "red";
  sideLabel: "蓝色方" | "红色方";
  ownText?: string;
  invadeText?: string;
  hasSample: boolean;
}

export interface JungleEarlyGankSideView {
  side: "overall" | "blue" | "red";
  sideLabel: "总体" | "蓝色方" | "红色方";
  level3Text: string;
  level4Text: string;
  hasSample: boolean;
}

export interface JungleMapLegendItem {
  key: string;
  label: string;
  type:
    | "position"
    | "gank"
    | "own-start"
    | "invade-start"
    | "level3-kill"
    | "level4-kill";
}

/** 对应 Akari 的 `prefShort`——用于触发行内部的紧凑偏好文本。 */
export const JUNGLE_PREF_SHORT: Record<JunglePreferenceKind, string> = {
  top: "偏上",
  mid: "偏中",
  bot: "偏下",
  topMid: "偏中上",
  midBot: "偏中下",
  balanced: "均衡",
};

/**
 * 对应 Akari 的 `W_` 色调映射：依据偏好倾斜的分路决定颜色，
 * 偏上/偏中上为绿色，偏中为琥珀色，偏下/偏中下为蓝色。
 */
export function junglePreferenceTone(kind: JunglePreferenceKind): JunglePreferenceTone {
  switch (kind) {
    case "top":
    case "topMid":
      return "top";
    case "mid":
      return "mid";
    case "bot":
    case "midBot":
      return "bot";
    default:
      return "balanced";
  }
}

export function junglePreferenceClass(kind: JunglePreferenceKind): string {
  return `jungle-pref-tone-${junglePreferenceTone(kind)}`;
}

/** 格式如 `偏中下 68%`；当 Akari 未提供百分比时仅显示 `均衡`。 */
export function junglePreferenceShortText(
  kind: JunglePreferenceKind,
  percentage: number | null,
): string {
  const label = JUNGLE_PREF_SHORT[kind] ?? JUNGLE_PREF_SHORT.balanced;
  return percentage === null ? label : `${label} ${percentage}%`;
}

export interface JunglePreferenceDisplayModel {
  tabKey: JunglePreferenceTabKey;
  tabLabel: string;
  sampleText: string;
  description: string;
  description2: string;
  mapPreference: {
    topText: string;
    midText: string;
    botText: string;
    preferenceText: string;
    sampleText: string;
  };
  objectives: JungleObjectiveMetricView[];
  firstClearSides: JungleFirstClearSideView[];
  earlyGankSides: JungleEarlyGankSideView[];
  mapLegends: {
    preferenceMap: JungleMapLegendItem[];
    earlyMap: JungleMapLegendItem[];
  };
}

function percentage(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function decimal(value: number | null, single = false): string {
  if (value === null) return "—";
  if (single && Number.isInteger(value)) return String(value);
  return value.toFixed(1);
}

function timeLabel(seconds: number | null | undefined): string | undefined {
  if (!seconds) return undefined;
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${(rounded % 60).toString().padStart(2, "0")}`;
}

function rateText(rate: number | null) {
  return rate === null ? "—" : percentage(rate);
}

function preferenceText(data: JunglePreferenceData) {
  return `${data.mapPreference.text}${data.mapPreference.percentage === null ? "" : ` ${data.mapPreference.percentage}%`}`;
}

function objectiveMetrics(data: JunglePreferenceData, mode: JungleObjectiveTextMode): JungleObjectiveMetricView[] {
  const objectives = data.objectives;
  const single = mode === "single";
  return [
    {
      key: "first-dragon",
      icon: "dragon",
      label: "一龙率",
      value: rateText(objectives.firstDragonRate),
    },
    {
      key: "voidgrub",
      icon: "voidgrub",
      label: single ? "潮虫" : "场均潮虫",
      value: decimal(objectives.avgVoidgrubs, single),
      firstTime: timeLabel(objectives.avgFirstVoidgrubTime),
    },
    {
      key: "solo-dragon",
      icon: "solo-dragon",
      label: "小龙单刷率",
      value: rateText(objectives.soloDragonRate),
    },
    {
      key: "herald",
      icon: "herald",
      label: single ? "先锋" : "场均先锋",
      value: decimal(objectives.avgHeralds, single),
      firstTime: timeLabel(objectives.avgFirstHeraldTime),
    },
    {
      key: "dragon",
      icon: "dragon",
      label: single ? "小龙" : "场均小龙",
      value: decimal(objectives.avgDragons, single),
      firstTime: timeLabel(objectives.avgFirstDragonTime),
    },
    {
      key: "baron",
      icon: "baron",
      label: single ? "大龙" : "场均大龙",
      value: decimal(objectives.avgBarons, single),
      firstTime: timeLabel(objectives.avgFirstBaronTime),
    },
  ];
}

function firstClearSideView(side: FirstClearSideSummary | null): JungleFirstClearSideView | null {
  if (!side) return null;
  return {
    side: side.side,
    sideLabel: side.side === "blue" ? "蓝色方" : "红色方",
    ownText: side.ownRate === null ? undefined : side.ownText,
    invadeText: side.invadeRate === null ? undefined : side.invadeText,
    hasSample: side.games > 0 && (side.ownRate !== null || side.invadeRate !== null),
  };
}

function earlyGankSideView(side: EarlyGankSideSummary | null): JungleEarlyGankSideView | null {
  if (!side) return null;
  return {
    side: side.key === "blueSide" ? "blue" : side.key === "redSide" ? "red" : "overall",
    sideLabel: side.key === "blueSide" ? "蓝色方" : side.key === "redSide" ? "红色方" : "总体",
    level3Text: side.level3Text,
    level4Text: side.level4Text,
    hasSample: side.games > 0,
  };
}

export function buildJunglePreferenceDisplayModel(tab: JunglePreferenceTab): JunglePreferenceDisplayModel | null {
  if (!tab.data) return null;
  const data = tab.data;
  return {
    tabKey: tab.key,
    tabLabel: tab.label,
    sampleText: `${data.sampleCount}场${data.sampleLabel}`,
    description: data.description,
    description2: data.description2,
    mapPreference: {
      topText: `上${data.mapPreference.topWeight}`,
      midText: `中${data.mapPreference.midWeight}`,
      botText: `下${data.mapPreference.botWeight}`,
      preferenceText: preferenceText(data),
      sampleText: `${data.sampleCount}场${data.sampleLabel}`,
    },
    objectives: objectiveMetrics(data, tab.objectiveTextMode),
    firstClearSides: [
      firstClearSideView(data.firstClear.blueSide),
      firstClearSideView(data.firstClear.redSide),
    ].filter((side): side is JungleFirstClearSideView => Boolean(side)),
    earlyGankSides: [
      earlyGankSideView(data.earlyGank.blueSide),
      earlyGankSideView(data.earlyGank.redSide),
    ].filter((side): side is JungleEarlyGankSideView => Boolean(side)),
    mapLegends: {
      preferenceMap: [
        { key: "top", label: "上半区", type: "position" },
        { key: "mid", label: "中路线", type: "position" },
        { key: "bot", label: "下半区", type: "position" },
        { key: "gank", label: "GANK 点", type: "gank" },
      ],
      earlyMap: [
        { key: "own-start", label: "常规开", type: "own-start" },
        { key: "invade-start", label: "入侵开", type: "invade-start" },
        { key: "level3-kill", label: "3级击杀", type: "level3-kill" },
        { key: "level4-kill", label: "4级击杀", type: "level4-kill" },
      ],
    },
  };
}
