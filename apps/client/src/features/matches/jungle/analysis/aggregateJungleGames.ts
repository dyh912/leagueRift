import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { analyzeJungleGame, zoneFromPosition } from "./analyzeSingleGame";
import { isSummonersRiftJungleMatch } from "./jungleRoles";
import { championSampleLimit, number, overallSampleLimit } from "./junglePrimitives";
import type { CampCounts, EarlyGankStats, JungleAggregate, JungleChampionAggregate, JungleGameAnalysis, JunglePathingProfile, LaneCounts, MapPosition, ObjectiveKey, TeamFirstClearStats, TeamSide } from "./types";

function emptyCampCounts(): CampCounts {
  return { blue: 0, wolves: 0, red: 0, raptors: 0 };
}

function emptyLaneCounts(): LaneCounts {
  return { top: 0, mid: 0, bot: 0 };
}

function emptyFirstClearStats(): TeamFirstClearStats {
  return {
    games: 0,
    own: emptyCampCounts(),
    invade: emptyCampCounts(),
  };
}

function emptyEarlyStats(): EarlyGankStats {
  return {
    games: 0,
    level3: 0,
    level4: 0,
    level3Lanes: emptyLaneCounts(),
    level4Lanes: emptyLaneCounts(),
  };
}

function addLaneCounts(counts: LaneCounts, positions: MapPosition[]) {
  for (const position of positions) {
    const lane = position.lane ?? zoneFromPosition(position);
    counts[lane] += 1;
  }
}

function addEarlyGank(stats: EarlyGankStats, analysis: JungleGameAnalysis) {
  if (analysis.earlyGankKnown === false) return;
  stats.games += 1;
  if (analysis.level3Gank) {
    stats.level3 += 1;
    addLaneCounts(stats.level3Lanes, analysis.level3GankPositions);
  }
  if (analysis.level4Gank) {
    stats.level4 += 1;
    addLaneCounts(stats.level4Lanes, analysis.level4GankPositions);
  }
}

export function sumCampCounts(counts: CampCounts): number {
  return counts.blue + counts.wolves + counts.red + counts.raptors;
}

export function aggregateAnalyses(analyses: JungleGameAnalysis[]): JungleAggregate | undefined {
  if (!analyses.length) return undefined;
  const objectiveFirstTimeSums: Record<ObjectiveKey, number> = {
    dragon: 0,
    voidgrubs: 0,
    herald: 0,
    baron: 0,
  };
  const objectiveFirstTimeCounts: Record<ObjectiveKey, number> = {
    dragon: 0,
    voidgrubs: 0,
    herald: 0,
    baron: 0,
  };
  const aggregate: JungleAggregate = {
    games: analyses.length,
    topZoneWeightSum: 0,
    midZoneWeightSum: 0,
    botZoneWeightSum: 0,
    totalZoneWeightSum: 0,
    avgTopZonePercentage: 0,
    avgMidZonePercentage: 0,
    avgBotZonePercentage: 0,
    topGanks: 0,
    midGanks: 0,
    botGanks: 0,
    firstClear: {
      blue: emptyFirstClearStats(),
      red: emptyFirstClearStats(),
    },
    earlyGank: {
      overall: emptyEarlyStats(),
      blue: emptyEarlyStats(),
      red: emptyEarlyStats(),
    },
    objectives: {
      sampleSize: 0,
      firstDragonSamples: 0,
      firstDragonRate: 0,
      soloDragonRate: 0,
      avgDragons: 0,
      avgVoidgrubs: 0,
      avgHeralds: 0,
      avgBarons: 0,
      firstTimes: {},
    },
    minutePositions: [],
    gankPositions: [],
    level3GankPositions: [],
    level4GankPositions: [],
  };

  let firstDragonWins = 0;
  let dragonTotal = 0;
  let soloDragonTotal = 0;
  let soloDragonSamples = 0;
  let voidgrubTotal = 0;
  let heraldTotal = 0;
  let baronTotal = 0;

  for (const analysis of analyses) {
    aggregate.topZoneWeightSum += analysis.topZoneWeightSum;
    aggregate.midZoneWeightSum += analysis.midZoneWeightSum;
    aggregate.botZoneWeightSum += analysis.botZoneWeightSum;
    aggregate.totalZoneWeightSum += analysis.totalZoneWeightSum;
    aggregate.topGanks += analysis.topGanks;
    aggregate.midGanks += analysis.midGanks;
    aggregate.botGanks += analysis.botGanks;
    aggregate.minutePositions.push(...analysis.minutePositions);
    aggregate.gankPositions.push(...analysis.gankPositions);
    aggregate.level3GankPositions.push(...analysis.level3GankPositions);
    aggregate.level4GankPositions.push(...analysis.level4GankPositions);

    if (analysis.startCamp) {
      const ownSide: TeamSide = analysis.teamId === 100 ? "blue" : "red";
      const stats = aggregate.firstClear[ownSide];
      stats.games += 1;
      const bucket = analysis.startCamp.side === ownSide ? stats.own : stats.invade;
      bucket[analysis.startCamp.camp] += 1;
    }

    const teamSide: TeamSide = analysis.teamId === 100 ? "blue" : "red";
    addEarlyGank(aggregate.earlyGank.overall, analysis);
    addEarlyGank(aggregate.earlyGank[teamSide], analysis);

    const objectives = analysis.objectives;
    if (objectives.complete === false) continue;
    aggregate.objectives.sampleSize += 1;
    dragonTotal += objectives.dragons;
    soloDragonTotal += objectives.soloDragons;
    soloDragonSamples += objectives.soloDragonSamples ?? objectives.dragons;
    voidgrubTotal += objectives.voidgrubs;
    heraldTotal += objectives.heralds;
    baronTotal += objectives.barons;
    if (objectives.gotFirstDragon !== undefined) {
      aggregate.objectives.firstDragonSamples += 1;
      if (objectives.gotFirstDragon) firstDragonWins += 1;
    }
    for (const key of Object.keys(objectives.firstTimes) as ObjectiveKey[]) {
      const value = objectives.firstTimes[key];
      if (!value) continue;
      objectiveFirstTimeSums[key] += value;
      objectiveFirstTimeCounts[key] += 1;
    }
  }

  const total = Math.max(1, aggregate.totalZoneWeightSum);
  aggregate.avgTopZonePercentage = aggregate.topZoneWeightSum / total;
  aggregate.avgMidZonePercentage = aggregate.midZoneWeightSum / total;
  aggregate.avgBotZonePercentage = aggregate.botZoneWeightSum / total;
  aggregate.objectives.firstDragonRate = aggregate.objectives.firstDragonSamples
    ? firstDragonWins / aggregate.objectives.firstDragonSamples
    : 0;
  aggregate.objectives.soloDragonRate = soloDragonSamples ? soloDragonTotal / soloDragonSamples : null;
  const objectiveGames = aggregate.objectives.sampleSize;
  aggregate.objectives.avgDragons = objectiveGames ? dragonTotal / objectiveGames : null;
  aggregate.objectives.avgVoidgrubs = objectiveGames ? voidgrubTotal / objectiveGames : null;
  aggregate.objectives.avgHeralds = objectiveGames ? heraldTotal / objectiveGames : null;
  aggregate.objectives.avgBarons = objectiveGames ? baronTotal / objectiveGames : null;
  for (const key of Object.keys(objectiveFirstTimeCounts) as ObjectiveKey[]) {
    if (objectiveFirstTimeCounts[key]) {
      aggregate.objectives.firstTimes[key] = objectiveFirstTimeSums[key] / objectiveFirstTimeCounts[key];
    }
  }

  return aggregate;
}

export function countSummaryJungleSamples(matches: RecentMatch[]): number {
  return matches.filter(isSummonersRiftJungleMatch).length;
}

export function analyzeJunglePathingProfile({
  matches,
  details,
  puuid,
  championId,
  gameId,
}: {
  matches: RecentMatch[];
  details: MatchDetail[];
  puuid?: string;
  championId?: number;
  gameId?: string;
}): JunglePathingProfile {
  const detailByGameId = new Map(details.map((detail) => [detail.gameId, detail]));
  const seen = new Set<string>();
  const analyses: JungleGameAnalysis[] = [];
  for (const match of matches) {
    if (seen.has(match.gameId)) continue;
    const detail = detailByGameId.get(match.gameId);
    if (!detail) continue;
    seen.add(match.gameId);
    const analysis = analyzeJungleGame(detail, match, puuid);
    if (analysis) analyses.push(analysis);
  }
  for (const detail of details) {
    if (seen.has(detail.gameId)) continue;
    const analysis = analyzeJungleGame(detail, undefined, puuid);
    if (analysis) analyses.push(analysis);
  }
  const startedAt = new Map(matches.map((match) => [match.gameId, match.startedAt ?? 0]));
  for (const detail of details) {
    if (!startedAt.get(detail.gameId)) startedAt.set(detail.gameId, number(detail.game.gameCreation ?? detail.game.gameStartTimestamp));
  }
  analyses.sort((left, right) => (startedAt.get(right.gameId) ?? 0) - (startedAt.get(left.gameId) ?? 0));
  const currentGame = gameId
    ? aggregateAnalyses(analyses.filter((analysis) => analysis.gameId === gameId).slice(0, 1))
    : undefined;
  const historicalAnalyses = gameId
    ? analyses.filter((analysis) => analysis.gameId !== gameId)
    : analyses;
  const overall = aggregateAnalyses(historicalAnalyses.slice(0, overallSampleLimit));
  const currentChampion = championId
    ? aggregateAnalyses(historicalAnalyses.filter((analysis) => analysis.championId === championId).slice(0, championSampleLimit))
    : undefined;
  const byChampion = aggregateByChampion(historicalAnalyses.slice(0, overallSampleLimit), startedAt);
  return {
    currentGame,
    currentGameId: gameId,
    overall,
    currentChampion,
    currentChampionId: championId,
    byChampion,
    timelineSamples: analyses.length,
    summaryJungleSamples: countSummaryJungleSamples(matches),
  };
}

/**
 * 按英雄对样本分组，并沿用与当前英雄标签页相同的 20 场上限进行聚合，
 * 使标签栏中每一项展示的数据都与 Akari 完全一致。
 */
function aggregateByChampion(analyses: JungleGameAnalysis[], startedAt: ReadonlyMap<string, number>): JungleChampionAggregate[] {
  const grouped = new Map<number, JungleGameAnalysis[]>();
  for (const analysis of analyses) {
    const champion = analysis.championId;
    if (!champion) continue;
    const bucket = grouped.get(champion);
    if (bucket) bucket.push(analysis);
    else grouped.set(champion, [analysis]);
  }
  return [...grouped.entries()]
    .flatMap(([championId, games]) => {
      const stats = aggregateAnalyses(games.slice(0, championSampleLimit));
      return stats ? [{ championId, games: stats.games, stats, lastPlayedAt: Math.max(...games.map((game) => startedAt.get(game.gameId) ?? 0)) }] : [];
    })
    .sort((left, right) => right.games - left.games || right.lastPlayedAt - left.lastPlayedAt || left.championId - right.championId);
}
