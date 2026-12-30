import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { championName } from "../../../../game-data";
import { championTabKey } from "../../JunglePreferenceViewModel";
import type { JungleChampionTabsMode, EarlyGankSideSummary, FirstClearSideSummary, JungleMapPoint, JunglePreferenceData, JunglePreferenceKind, JunglePreferenceTab, JunglePreferenceViewModel } from "../../JunglePreferenceViewModel";
import type { JungleAnalysisDiagnostics } from "../../jungleAnalysisRuntime";
import { analyzeJunglePathingProfile, sumCampCounts } from "../analysis/aggregateJungleGames";
import { zoneFromPosition } from "../analysis/analyzeSingleGame";
import { blueSideCamps, campLabels, laneLabels, preferenceLabels, redSideCamps } from "../analysis/junglePrimitives";
import type { Camp, CampCounts, EarlyGankStats, JungleAggregate, JungleEarlyGankSideDetail, JungleFirstClearSideDetail, JungleMapSample, JunglePathingProfile, JungleStyleSummary, Lane, LaneCounts, MapPosition, PreferenceKind, TeamFirstClearStats, TeamSide } from "../analysis/types";

function percentage(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function decimal(value: number | null): string {
  if (value === null) return "—";
  return value >= 10 ? value.toFixed(1) : value.toFixed(2).replace(/\.?0+$/, "");
}

function laneBreakdown(counts: LaneCounts): string {
  return (Object.keys(counts) as Lane[])
    .filter((lane) => counts[lane] > 0)
    .map((lane) => `${laneLabels[lane]}${counts[lane]}`)
    .join(" / ");
}

function campBreakdown(counts: CampCounts, total: number): string {
  return (Object.keys(counts) as Camp[])
    .filter((camp) => counts[camp] > 0)
    .sort((left, right) => counts[right] - counts[left])
    .map((camp) => `${campLabels[camp]}开 ${percentage(counts[camp] / Math.max(1, total))}`)
    .join("，");
}

export function getMapPreference(stats: JungleAggregate): { kind: PreferenceKind; pct?: number } {
  const top = stats.avgTopZonePercentage;
  const mid = stats.avgMidZonePercentage;
  const bot = stats.avgBotZonePercentage;
  const topMid = top + mid;
  const midBot = mid + bot;
  if (midBot >= 0.7 && top <= 0.28) return { kind: "midBot", pct: Math.round(midBot * 100) };
  if (topMid >= 0.7 && bot <= 0.28) return { kind: "topMid", pct: Math.round(topMid * 100) };
  const ranked = [
    { kind: "top" as const, value: top },
    { kind: "mid" as const, value: mid },
    { kind: "bot" as const, value: bot },
  ].sort((left, right) => right.value - left.value);
  if (ranked[0].value >= 0.4 && ranked[0].value - ranked[1].value >= 0.08) {
    return { kind: ranked[0].kind, pct: Math.round(ranked[0].value * 100) };
  }
  return { kind: "balanced" };
}

function campPosition(side: TeamSide, camp: Camp): MapPosition {
  const source = side === "blue" ? blueSideCamps : redSideCamps;
  const found = source.find((entry) => entry.camp === camp) ?? source[0];
  return { x: found.x, y: found.y };
}

function addStartMapPoints(
  points: JungleMapPoint[],
  teamSide: TeamSide,
  campSide: TeamSide,
  counts: CampCounts,
  kind: "own" | "invade",
) {
  const total = sumCampCounts(counts);
  if (!total) return;
  for (const camp of Object.keys(counts) as Camp[]) {
    const count = counts[camp];
    if (!count) continue;
    const sideLabel = teamSide === "blue" ? "蓝色方" : "红色方";
    const kindLabel = kind === "own" ? "常规开" : "入侵开";
    const position = campPosition(campSide, camp);
    points.push({
      id: `${teamSide}-${campSide}-${kind}-${camp}`,
      x: position.x,
      y: position.y,
      kind: kind === "own" ? "ownStart" : "invadeStart",
      title: `${sideLabel} ${kindLabel} ${campLabels[camp]}：${count} 次，${percentage(count / total)}`,
    });
  }
}

function addKillMapPoints(
  points: JungleMapPoint[],
  positions: MapPosition[],
  level: "level3" | "level4",
) {
  for (const [index, position] of positions.entries()) {
    const lane = position.lane ?? zoneFromPosition(position);
    points.push({
      id: `${level}-${position.x}-${position.y}-${index}`,
      x: position.x,
      y: position.y,
      lane,
      kind: level === "level3" ? "level3Kill" : "level4Kill",
      title: `${level === "level3" ? "3级抓" : "4级抓"} ${laneLabels[lane]}：真实击杀位置`,
    });
  }
}

function firstClearSummary(side: "blue" | "red", stats: TeamFirstClearStats): FirstClearSideSummary | null {
  if (!stats.games) return null;
  const ownTotal = sumCampCounts(stats.own);
  const invadeTotal = sumCampCounts(stats.invade);
  return {
    side,
    label: side === "blue" ? "蓝色方" : "红色方",
    games: stats.games,
    ownRate: ownTotal ? ownTotal / stats.games : null,
    invadeRate: invadeTotal ? invadeTotal / stats.games : null,
    ownText: ownTotal ? `常规开 ${percentage(ownTotal / stats.games)}（${campBreakdown(stats.own, ownTotal)}）` : "常规开 暂无样本",
    invadeText: invadeTotal ? `入侵开 ${percentage(invadeTotal / stats.games)}（${campBreakdown(stats.invade, invadeTotal)}）` : "入侵开 暂无样本",
  };
}

function earlyGankSummary(key: EarlyGankSideSummary["key"], label: string, stats: EarlyGankStats): EarlyGankSideSummary {
  const level3Lanes = laneBreakdown(stats.level3Lanes);
  const level4Lanes = laneBreakdown(stats.level4Lanes);
  return {
    key,
    label,
    games: stats.games,
    level3Rate: stats.games ? stats.level3 / stats.games : null,
    level4Rate: stats.games ? stats.level4 / stats.games : null,
    level3Text: stats.games ? `3级抓 ${percentage(stats.level3 / stats.games)}${level3Lanes ? `（${level3Lanes}）` : ""}` : "3级抓 暂无样本",
    level4Text: stats.games ? `4级抓 ${percentage(stats.level4 / stats.games)}${level4Lanes ? `（${level4Lanes}）` : ""}` : "4级抓 暂无样本",
  };
}

function toSamples(positions: MapPosition[]): JungleMapSample[] {
  return positions.map((position) => ({
    x: position.x,
    y: position.y,
    lane: position.lane ?? zoneFromPosition(position),
  }));
}

function firstClearDetail(side: TeamSide, stats: TeamFirstClearStats): JungleFirstClearSideDetail | null {
  if (!stats.games) return null;
  return { side, games: stats.games, own: { ...stats.own }, invade: { ...stats.invade } };
}

function earlyGankDetail(side: TeamSide, stats: EarlyGankStats): JungleEarlyGankSideDetail | null {
  if (!stats.games) return null;
  return { side, games: stats.games, level3: stats.level3, level4: stats.level4 };
}

function buildMapPoints(stats: JungleAggregate): JunglePreferenceData["maps"] {
  const routePoints: JungleMapPoint[] = [
    ...stats.minutePositions.slice(-120).map((position, index) => ({
      id: `route-${position.x}-${position.y}-${index}`,
      x: position.x,
      y: position.y,
      lane: position.lane ?? zoneFromPosition(position),
      kind: "route" as const,
      title: `${laneLabels[position.lane ?? zoneFromPosition(position)]}侧路线点`,
    })),
    ...stats.gankPositions.slice(-80).map((position, index) => ({
      id: `gank-${position.x}-${position.y}-${index}`,
      x: position.x,
      y: position.y,
      lane: position.lane ?? zoneFromPosition(position),
      kind: "gank" as const,
      title: `${laneLabels[position.lane ?? zoneFromPosition(position)]}路 GANK 点`,
    })),
  ];
  const startCampPoints: JungleMapPoint[] = [];
  const level3KillPoints: JungleMapPoint[] = [];
  const level4KillPoints: JungleMapPoint[] = [];
  addStartMapPoints(startCampPoints, "blue", "blue", stats.firstClear.blue.own, "own");
  addStartMapPoints(startCampPoints, "blue", "red", stats.firstClear.blue.invade, "invade");
  addStartMapPoints(startCampPoints, "red", "red", stats.firstClear.red.own, "own");
  addStartMapPoints(startCampPoints, "red", "blue", stats.firstClear.red.invade, "invade");
  addKillMapPoints(level3KillPoints, stats.level3GankPositions, "level3");
  addKillMapPoints(level4KillPoints, stats.level4GankPositions, "level4");
  const laneSamples = (positions: MapPosition[]) => positions.map((position) => ({ ...position, lane: position.lane ?? zoneFromPosition(position) }));
  return { routePoints, startCampPoints, level3KillPoints, level4KillPoints,
    minuteSamples: laneSamples(stats.minutePositions),
    gankSamples: laneSamples(stats.gankPositions),
    level3Samples: laneSamples(stats.level3GankPositions),
    level4Samples: laneSamples(stats.level4GankPositions),
  };
}

function statsToPreferenceData(stats: JungleAggregate, sampleLabel: string): JunglePreferenceData {
  const preference = getMapPreference(stats);
  const isSingleGame = stats.games === 1 && sampleLabel === "本局时间线";
  return {
    sampleCount: stats.games,
    sampleLabel,
    mapPreference: {
      topWeight: Math.round(stats.topZoneWeightSum),
      midWeight: Math.round(stats.midZoneWeightSum),
      botWeight: Math.round(stats.botZoneWeightSum),
      kind: preference.kind as JunglePreferenceKind,
      text: preferenceLabels[preference.kind],
      percentage: preference.pct ?? null,
    },
    objectives: {
      firstDragonRate: stats.objectives.firstDragonSamples ? stats.objectives.firstDragonRate : null,
      soloDragonRate: stats.objectives.soloDragonRate,
      avgDragons: stats.objectives.avgDragons,
      avgVoidgrubs: stats.objectives.avgVoidgrubs,
      avgHeralds: stats.objectives.avgHeralds,
      avgBarons: stats.objectives.avgBarons,
      avgFirstDragonTime: stats.objectives.firstTimes.dragon ?? null,
      avgFirstVoidgrubTime: stats.objectives.firstTimes.voidgrubs ?? null,
      avgFirstHeraldTime: stats.objectives.firstTimes.herald ?? null,
      avgFirstBaronTime: stats.objectives.firstTimes.baron ?? null,
    },
    firstClear: {
      blueSide: firstClearSummary("blue", stats.firstClear.blue),
      redSide: firstClearSummary("red", stats.firstClear.red),
    },
    earlyGank: {
      overall: earlyGankSummary("overall", "总体", stats.earlyGank.overall),
      blueSide: stats.earlyGank.blue.games ? earlyGankSummary("blueSide", "蓝色方", stats.earlyGank.blue) : null,
      redSide: stats.earlyGank.red.games ? earlyGankSummary("redSide", "红色方", stats.earlyGank.red) : null,
    },
    maps: {
      ...buildMapPoints(stats),
      minuteSamples: toSamples(stats.minutePositions),
      gankSamples: toSamples(stats.gankPositions),
      level3Samples: toSamples(stats.level3GankPositions),
      level4Samples: toSamples(stats.level4GankPositions),
    },
    firstClearDetail: {
      blue: firstClearDetail("blue", stats.firstClear.blue),
      red: firstClearDetail("red", stats.firstClear.red),
    },
    earlyGankDetail: {
      blue: earlyGankDetail("blue", stats.earlyGank.blue),
      red: earlyGankDetail("red", stats.earlyGank.red),
    },
    laneWeights: {
      top: stats.topZoneWeightSum,
      mid: stats.midZoneWeightSum,
      bot: stats.botZoneWeightSum,
    },
    description: isSingleGame
      ? "基于该局时间线数据分析。地图偏好使用 上/中/下 三分区加权（前14分钟每整分钟的位置权重1，击杀参与权重5）。"
      : "基于该玩家近期打野局的时间线数据分析。地图偏好使用 上/中/下 三分区加权（前14分钟每整分钟的位置权重1，击杀参与权重5）。",
    description2: isSingleGame
      ? "首清取1分钟±15秒内的位置，仅在营地2000坐标单位内推断。3/4级抓是基于3/4分钟帧伤害、等级/补刀与击杀参与的估计；缺帧不计分母。资源均值仅计完整时间线，首获时间只计己方；单刷率仅计可确认助攻的己方小龙事件。"
      : "首清取1分钟±15秒内的位置，仅在营地2000坐标单位内推断，按红蓝方统计。3/4级抓是基于3/4分钟帧伤害、等级/补刀与击杀参与的估计；缺帧不计分母。资源均值仅计完整时间线，首获时间只计己方；单刷率仅计可确认助攻的己方小龙事件。",
  };
}

function compactFirstClearSide(side: FirstClearSideSummary | null): string | undefined {
  if (!side) return undefined;
  const parts = [
    side.ownRate !== null ? side.ownText : "",
    side.invadeRate !== null ? side.invadeText : "",
  ].filter(Boolean);
  return parts.length ? `${side.label}${parts.join(" / ")}` : undefined;
}

function preferenceText(data: JunglePreferenceData) {
  return `${data.mapPreference.text}${data.mapPreference.percentage === null ? "" : ` ${data.mapPreference.percentage}%`}`;
}

export function buildJungleStyleSummary({
  matches,
  details = [],
  puuid,
  championId,
}: {
  matches: RecentMatch[];
  details?: MatchDetail[];
  puuid?: string;
  championId?: number;
}): JungleStyleSummary | null {
  const profile = analyzeJunglePathingProfile({ matches, details, puuid, championId });
  const stats = profile.currentChampion ?? profile.overall;
  if (!stats) return null;

  const data = statsToPreferenceData(stats, championId ? "同英雄样本" : "总体样本");
  const mapText = `地图${preferenceText(data)} · 上${data.mapPreference.topWeight} 中${data.mapPreference.midWeight} 下${data.mapPreference.botWeight}`;
  const firstClearText = [
    compactFirstClearSide(data.firstClear.blueSide),
    compactFirstClearSide(data.firstClear.redSide),
  ].filter(Boolean).join("；") || "首清样本不足";
  const earlyText = `${data.earlyGank.overall.level3Text} · ${data.earlyGank.overall.level4Text}`;
  const objectiveText = [
    `一龙率${data.objectives.firstDragonRate === null ? "—" : percentage(data.objectives.firstDragonRate)}`,
    `小龙单刷率${data.objectives.soloDragonRate === null ? "—" : percentage(data.objectives.soloDragonRate)}`,
    `小龙${decimal(data.objectives.avgDragons)}`,
    `潮虫${decimal(data.objectives.avgVoidgrubs)}`,
    `先锋${decimal(data.objectives.avgHeralds)}`,
  ].join(" · ");

  return {
    sampleCount: data.sampleCount,
    title: championId ? "当前英雄打野风格" : "打野风格",
    mapText,
    firstClearText,
    earlyText,
    objectiveText,
    shortText: `${preferenceText(data)}｜${data.earlyGank.overall.level3Text}｜一龙率${data.objectives.firstDragonRate === null ? "—" : percentage(data.objectives.firstDragonRate)}`,
  };
}

export function buildJunglePreferenceViewModel({
  matches,
  details = [],
  puuid,
  championId,
  championNames,
  playerName,
  teamId,
  gameId,
  loading = false,
  error,
  diagnostics,
  loaded = false,
  championTabsMode = "current",
  profile: sampleProfile,
}: {
  matches: RecentMatch[];
  details?: MatchDetail[];
  puuid?: string;
  championId?: number;
  championNames?: ReadonlyMap<number, string>;
  playerName?: string;
  teamId?: 100 | 200;
  gameId?: string;
  loading?: boolean;
  error?: string;
  diagnostics?: JungleAnalysisDiagnostics;
  loaded?: boolean;
  championTabsMode?: JungleChampionTabsMode;
  profile?: JunglePathingProfile;
}): JunglePreferenceViewModel {
  const profile = sampleProfile ?? analyzeJunglePathingProfile({ matches, details, puuid, championId, gameId });
  const titleChampion = championId ? championName(championId, championNames) : "当前英雄";
  const thisGameData = profile.currentGame ? statsToPreferenceData(profile.currentGame, "本局时间线") : null;
  const overallData = profile.overall ? statsToPreferenceData(profile.overall, "总体样本") : null;
  const championTabs = buildChampionTabs(profile, championId, championNames, championTabsMode);
  const isLoading = loading && !thisGameData && !overallData && !championTabs.some((tab) => tab.data);
  const tabs: JunglePreferenceTab[] = [
    ...(gameId ? [{
      key: "thisGame" as const,
      label: `本局(${thisGameData?.sampleCount ?? 0})`,
      sampleCount: thisGameData?.sampleCount ?? 0,
      loading: loading && !thisGameData,
      objectiveTextMode: "single" as const,
      data: thisGameData,
    }] : []),
    ...championTabs.map((tab) => ({ ...tab, loading: loading && !tab.data })),
    {
      key: "overall",
      label: `总体(${overallData?.sampleCount ?? 0})`,
      sampleCount: overallData?.sampleCount ?? 0,
      loading: loading && !overallData,
      objectiveTextMode: "average",
      data: overallData,
    },
  ];
  return {
    player: {
      puuid: puuid ?? "",
      name: playerName ?? "打野玩家",
      championId: championId ?? 0,
      championName: titleChampion,
      teamId,
    },
    tabs,
    activeTabKey: thisGameData
      ? "thisGame"
      : championTabs.find((tab) => tab.championId === championId)?.key
        ?? "overall",
    loading: isLoading,
    diagnostics,
    error: error || (loaded && (diagnostics?.jungleSummaryCount ?? profile.summaryJungleSamples) > 0 && profile.timelineSamples === 0 && (diagnostics?.timelinesLoaded ?? 0) === 0
      ? `找到 ${diagnostics?.jungleSummaryCount ?? profile.summaryJungleSamples} 场打野记录，但${diagnostics?.timelinesFailed ? "时间线读取失败" : "没有可用的打野时间线"}` : undefined),
  };
}

/** 标签页只能来源于经过权威解析的打野对局样本。 */
function buildChampionTabs(profile: JunglePathingProfile, championId: number | undefined, championNames: ReadonlyMap<number, string> | undefined, mode: JungleChampionTabsMode): JunglePreferenceTab[] {
  return profile.byChampion
    .filter((entry) => entry.games > 0 && entry.stats != null && (mode === "all" || entry.championId === championId))
    .map((entry): JunglePreferenceTab => {
      const data = statsToPreferenceData(entry.stats, "同英雄样本");
      return { key: mode === "all" ? championTabKey(entry.championId) : "hero", championId: entry.championId,
        label: `${championName(entry.championId, championNames)}(${entry.games})`, sampleCount: entry.games,
        loading: false, objectiveTextMode: "average", data };
    });
}
