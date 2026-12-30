import {
  calculateChampionUsage,
  calculatePersona,
  calculateRecentForm,
  calculateRolePreference,
  resolveHighlight,
  selectChampionAnalysisMatches,
  sortIdentityMatches,
} from "./summonerIdentityCalculators";
import type {
  SummonerIdentityBuildInput,
  SummonerIdentityCardViewModel,
  SummonerIdentityDebugSnapshot,
} from "./summonerIdentity.types";

export interface BuiltSummonerIdentity {
  viewModel: SummonerIdentityCardViewModel;
  debug: SummonerIdentityDebugSnapshot;
}

export function buildSummonerIdentity(input: SummonerIdentityBuildInput): BuiltSummonerIdentity {
  const recentRankedMatches = sortIdentityMatches(input.matches).slice(0, 20);
  const analysisMatches = selectChampionAnalysisMatches(input.matches, input.now);
  const roleAnalysis = calculateRolePreference(recentRankedMatches);
  const champions = calculateChampionUsage(analysisMatches, input.championNames).slice(0, 2);
  const formAnalysis = calculateRecentForm(recentRankedMatches);
  const personaAnalysis = calculatePersona(recentRankedMatches, roleAnalysis);
  const highlight = resolveHighlight({
    matches: recentRankedMatches,
    ranked: input.ranked,
    championMastery: input.championMastery,
    championNames: input.championNames,
    heroRankings: input.heroRankings,
    allowMockRanking: input.allowMockRanking,
  });
  const timestamps = analysisMatches.map((match) => match.startedAt).filter((value) => Number.isFinite(value) && value > 0);
  const summonerKey = `${input.account.region}:${input.account.puuid}`;
  const viewModel: SummonerIdentityCardViewModel = {
    summonerKey,
    puuid: input.account.puuid,
    identity: {
      gameName: input.account.gameName,
      tagLine: input.account.tagLine ?? "",
      profileIconId: input.account.profileIconId ?? 0,
      summonerLevel: input.account.summonerLevel ?? 0,
    },
    persona: personaAnalysis.persona,
    form: formAnalysis.form,
    roles: roleAnalysis.roles,
    champions,
    highlight,
    sample: {
      matchCount: analysisMatches.length,
      fromTime: timestamps.length ? Math.min(...timestamps) : null,
      toTime: timestamps.length ? Math.max(...timestamps) : null,
    },
    loading: false,
    partialLoading: false,
    error: analysisMatches.length ? undefined : "暂无可用的标准召唤师峡谷排位战绩",
  };
  const debug: SummonerIdentityDebugSnapshot = {
    puuid: input.account.puuid,
    sampleMatches: analysisMatches.length,
    roleCounts: roleAnalysis.counts,
    championCounts: Object.fromEntries(champions.map((champion) => [String(champion.championId), champion.games])),
    recentForm: {
      wins: formAnalysis.wins,
      losses: formAnalysis.losses,
      streak: formAnalysis.currentWinStreak || -formAnalysis.currentLoseStreak,
    },
    personaScores: personaAnalysis.scores,
    selectedPersona: personaAnalysis.persona?.key ?? null,
    highlightCandidates: [
      input.heroRankings?.some((result) => result.status === "available" && result.placements.length > 0) ? "hero-ranking" : "hero-ranking-unavailable",
      formAnalysis.currentWinStreak >= 2 ? "win-streak" : "win-streak-unavailable",
      formAnalysis.mvpCount > 0 ? "mvp" : "mvp-unavailable",
      input.championMastery?.topChampions.length ? "mastery" : "mastery-unavailable",
      input.ranked.some((entry) => entry.tier.toUpperCase() !== "NA") ? "rank" : "rank-unavailable",
    ],
  };
  return { viewModel, debug };
}

export function summonerIdentityInputSignature({
  account,
  ranked,
  matches,
  championNames,
  championMastery,
}: Pick<SummonerIdentityBuildInput, "account" | "ranked" | "matches" | "championNames" | "championMastery">): string {
  const matchSignature = matches.map((match) => [
    match.gameId,
    match.startedAt,
    match.queueId,
    match.mapId,
    match.championId,
    match.win ? 1 : 0,
    match.kills,
    match.deaths,
    match.assists,
    match.killParticipation,
    match.damageShare,
    match.teamPosition,
    match.gameMode,
    match.queueCategory ?? "",
    match.itemIds.join(","),
  ].join(":")).join("|");
  const rankSignature = ranked.map((entry) => [entry.queue, entry.tier, entry.division, entry.leaguePoints, entry.wins, entry.losses].join(":")).join("|");
  const masterySignature = championMastery?.topChampions.map((entry) => [entry.championId, entry.championLevel, entry.championPoints].join(":")).join("|") ?? "";
  const namesSignature = championNames
    ? [...championNames.entries()].sort(([left], [right]) => left - right).map(([id, name]) => `${id}:${name}`).join("|")
    : "";
  return [
    account.region,
    account.puuid,
    account.sgpServerId ?? "",
    account.profileIconId ?? 0,
    account.summonerLevel ?? 0,
    rankSignature,
    masterySignature,
    namesSignature,
    matchSignature,
  ].join("||");
}

export function createLoadingSummonerIdentity(account?: SummonerIdentityBuildInput["account"]): SummonerIdentityCardViewModel | null {
  if (!account?.puuid) return null;
  return {
    summonerKey: `${account.region}:${account.puuid}`,
    puuid: account.puuid,
    identity: {
      gameName: account.gameName,
      tagLine: account.tagLine ?? "",
      profileIconId: account.profileIconId ?? 0,
      summonerLevel: account.summonerLevel ?? 0,
    },
    persona: null,
    form: null,
    roles: { primary: null, secondary: null },
    champions: [],
    highlight: null,
    sample: { matchCount: 0, fromTime: null, toTime: null },
    loading: true,
    partialLoading: false,
  };
}
