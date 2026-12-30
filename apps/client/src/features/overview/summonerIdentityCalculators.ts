import type { FriendRankingEntry, HeroRankingResult, LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import { championName, queueRanked } from "../../game-data";
import {
  isSummonersRiftPositionContext,
  resolveMatchPosition,
  type KnownMatchPosition,
} from "../../shared/match/position/MatchPositionResolver";
import type {
  ChampionUsageSummary,
  RoleSummary,
  SummonerForm,
  SummonerHighlight,
  SummonerPersona,
  SummonerPersonaKey,
  SummonerRole,
} from "./summonerIdentity.types";

const identityRoles: readonly SummonerRole[] = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
const thirtyDaysMs = 30 * 24 * 60 * 60 * 1_000;

export interface RoleAnalysis {
  roles: {
    primary: RoleSummary | null;
    secondary: RoleSummary | null;
  };
  counts: Record<SummonerRole, number>;
  validGames: number;
}

export interface PersonaAnalysis {
  persona: SummonerPersona | null;
  scores: Partial<Record<SummonerPersonaKey, number>>;
}

export interface RecentFormAnalysis {
  form: SummonerForm | null;
  wins: number;
  losses: number;
  winRate: number;
  avgKda: number;
  currentWinStreak: number;
  currentLoseStreak: number;
  mvpCount: number;
}

export function sortIdentityMatches(matches: readonly RecentMatch[]): RecentMatch[] {
  return matches
    .filter(isStandardRankedSummonersRiftMatch)
    .slice()
    .sort((left, right) => normalizeTimestamp(right.startedAt) - normalizeTimestamp(left.startedAt));
}

export function selectChampionAnalysisMatches(matches: readonly RecentMatch[], now = Date.now()): RecentMatch[] {
  const rankedMatches = sortIdentityMatches(matches);
  const recentThirtyDays = rankedMatches.filter((match) => {
    const timestamp = normalizeTimestamp(match.startedAt);
    return timestamp > 0 && timestamp >= now - thirtyDaysMs;
  });
  return (recentThirtyDays.length >= 20 ? recentThirtyDays : rankedMatches).slice(0, 20);
}

export function isStandardRankedSummonersRiftMatch(match: RecentMatch): boolean {
  return match.mapId === 11
    && queueRanked(match)
    && isSummonersRiftPositionContext({
      mapId: match.mapId,
      queueId: match.queueId,
      queueCategory: match.queueCategory,
      gameMode: match.gameMode,
    });
}

export function calculateRolePreference(matches: readonly RecentMatch[]): RoleAnalysis {
  const counts = emptyRoleCounts();
  for (const match of matches.slice(0, 20)) {
    const position = resolveMatchPosition(match, undefined, {
      mapId: match.mapId,
      queueId: match.queueId,
      queueCategory: match.queueCategory,
      gameMode: match.gameMode,
    }).position;
    if (isIdentityRole(position)) counts[position] += 1;
  }

  const validGames = Object.values(counts).reduce((total, games) => total + games, 0);
  const rankedRoles = identityRoles
    .map((role) => ({ role, games: counts[role] }))
    .filter((entry) => entry.games > 0)
    .sort((left, right) => right.games - left.games || identityRoles.indexOf(left.role) - identityRoles.indexOf(right.role));
  const toSummary = (entry?: { role: SummonerRole; games: number }): RoleSummary | null => entry
    ? {
        role: entry.role,
        games: entry.games,
        percentage: validGames ? Math.round((entry.games / validGames) * 100) : 0,
      }
    : null;

  return {
    roles: {
      primary: toSummary(rankedRoles[0]),
      secondary: toSummary(rankedRoles[1]),
    },
    counts,
    validGames,
  };
}

export function calculateChampionUsage(
  matches: readonly RecentMatch[],
  championNames?: ReadonlyMap<number, string>,
): ChampionUsageSummary[] {
  const grouped = new Map<number, { championId: number; games: number; wins: number; kills: number; deaths: number; assists: number }>();
  for (const match of matches) {
    const current = grouped.get(match.championId) ?? {
      championId: match.championId,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
    };
    current.games += 1;
    current.wins += match.win ? 1 : 0;
    current.kills += match.kills;
    current.deaths += match.deaths;
    current.assists += match.assists;
    grouped.set(match.championId, current);
  }

  return [...grouped.values()]
    .map((entry) => ({
      championId: entry.championId,
      championName: championName(entry.championId, championNames),
      games: entry.games,
      wins: entry.wins,
      winRate: Math.round((entry.wins / Math.max(1, entry.games)) * 100),
      kda: Number(((entry.kills + entry.assists) / Math.max(1, entry.deaths)).toFixed(1)),
    }))
    .sort((left, right) => right.games - left.games || right.wins - left.wins || right.winRate - left.winRate);
}

export function calculateRecentForm(matches: readonly RecentMatch[]): RecentFormAnalysis {
  const formMatches = matches.slice(0, 5);
  if (formMatches.length < 3) {
    return {
      form: null,
      wins: formMatches.filter((match) => match.win).length,
      losses: formMatches.filter((match) => !match.win).length,
      winRate: formMatches.length ? Math.round((formMatches.filter((match) => match.win).length / formMatches.length) * 100) : 0,
      avgKda: average(formMatches.map(matchKda)),
      currentWinStreak: currentStreak(formMatches, true),
      currentLoseStreak: currentStreak(formMatches, false),
      mvpCount: formMatches.filter(isMvpMatch).length,
    };
  }

  const wins = formMatches.filter((match) => match.win).length;
  const losses = formMatches.length - wins;
  const winRate = Math.round((wins / formMatches.length) * 100);
  const currentWinStreak = currentStreak(formMatches, true);
  const currentLoseStreak = currentStreak(formMatches, false);
  const label = currentWinStreak >= 5
    ? { key: "hot-streak" as const, label: "炽热连胜", icon: "🔥" }
    : currentWinStreak >= 3
      ? { key: "hot" as const, label: "状态火热", icon: "🔥" }
      : currentLoseStreak >= 5
        ? { key: "losing-streak" as const, label: "深陷连败", icon: "❄" }
        : currentLoseStreak >= 3
          ? { key: "cold" as const, label: "状态低迷", icon: "↓" }
          : winRate >= 80
            ? { key: "hot" as const, label: "手感火热", icon: "✦" }
            : winRate >= 60
              ? { key: "steady" as const, label: "状态不错", icon: "✦" }
              : winRate >= 40
                ? { key: "steady" as const, label: "状态平稳", icon: "·" }
                : winRate >= 20
                  ? { key: "needs-adjustment" as const, label: "状态欠佳", icon: "↓" }
                  : { key: "needs-adjustment" as const, label: "需要调整", icon: "↓" };

  return {
    form: {
      ...label,
      winRate,
      games: formMatches.length,
    },
    wins,
    losses,
    winRate,
    avgKda: average(formMatches.map(matchKda)),
    currentWinStreak,
    currentLoseStreak,
    mvpCount: formMatches.filter(isMvpMatch).length,
  };
}

export function calculatePersona(matches: readonly RecentMatch[], roleAnalysis = calculateRolePreference(matches)): PersonaAnalysis {
  if (matches.length < 5) return { persona: null, scores: {} };

  const roleRates = identityRoles.reduce<Record<SummonerRole, number>>((result, role) => {
    result[role] = roleAnalysis.validGames ? roleAnalysis.counts[role] / roleAnalysis.validGames : 0;
    return result;
  }, emptyRoleRates());
  const avgKills = average(matches.map((match) => match.kills));
  const avgDeaths = average(matches.map((match) => match.deaths));
  const avgAssists = average(matches.map((match) => match.assists));
  const avgKda = average(matches.map(matchKda));
  const avgKillParticipation = average(matches.map((match) => clamp(match.killParticipation / 100)));
  const avgDamageShare = average(matches.map((match) => clamp(match.damageShare / 100)));
  const winRate = matches.filter((match) => match.win).length / matches.length;
  const mvpRate = matches.filter(isMvpMatch).length / matches.length;
  const championUsage = calculateChampionUsage(matches);
  const topChampionUsageRate = championUsage[0] ? championUsage[0].games / matches.length : 0;
  const distinctRoleCount = Object.values(roleRates).filter((rate) => rate > 0).length;
  const maxRoleRate = Math.max(...Object.values(roleRates), 0);
  const roleDiversityScore = distinctRoleCount >= 3 && maxRoleRate <= 0.55
    ? Math.min(1, distinctRoleCount / 4) * (1 - maxRoleRate)
    : 0;

  const scores: Partial<Record<SummonerPersonaKey, number>> = {
    "team-guardian": roleRates.UTILITY * 0.45 + normalize(avgAssists, 12) * 0.25 + avgKillParticipation * 0.30,
    "team-engine": avgKillParticipation * 0.50 + normalize(avgAssists, 12) * 0.25 + winRate * 0.25,
    carry: avgDamageShare * 0.40 + normalize(avgKda, 6) * 0.25 + mvpRate * 0.20 + winRate * 0.15,
    "hero-specialist": topChampionUsageRate,
    versatile: roleDiversityScore,
    stable: normalizeInverse(avgDeaths, 8) * 0.35 + normalize(avgKda, 6) * 0.30 + winRate * 0.35,
  };
  const rankedScores = Object.entries(scores)
    .map(([key, score]) => ({ key: key as SummonerPersonaKey, score: score ?? 0 }))
    .sort((left, right) => right.score - left.score);
  const top = rankedScores[0];
  const second = rankedScores[1];
  if (!top || top.score < 0.4 || top.score - (second?.score ?? 0) < 0.05) {
    return { persona: null, scores };
  }

  const meta = personaMeta[top.key];
  const persona: SummonerPersona = {
    key: top.key,
    label: meta.label,
    description: personaDescription(top.key, {
      sampleSize: matches.length,
      roleRates,
      avgAssists,
      avgKillParticipation,
      avgKda,
      avgDeaths,
      avgDamageShare,
      mvpRate,
      winRate,
      topChampionUsageRate,
      distinctRoleCount,
      maxRoleRate,
      avgKills,
    }),
    confidence: Math.round(top.score * 100),
  };
  return { persona, scores };
}

export function resolveHighlight({
  matches,
  ranked,
  championMastery,
  championNames,
  heroRankings = [],
  allowMockRanking = false,
}: {
  matches: readonly RecentMatch[];
  ranked: FriendRankingEntry["ranked"];
  championMastery?: LeagueSnapshot["championMastery"];
  championNames?: ReadonlyMap<number, string>;
  heroRankings?: HeroRankingResult[];
  allowMockRanking?: boolean;
}): SummonerHighlight | null {
  const ranking = heroRankings.find((result) => result.status === "available" && (allowMockRanking || result.source !== "mock") && result.placements.some((p) => p.rank >= 1 && p.rank <= 100));
  if (ranking) {
    const placement = [...ranking.placements].sort((left, right) => left.rank - right.rank)[0];
    const scope = placement.scopeLabel;
    const name = championName(ranking.championId, championNames);
    return {
      icon: "✦",
      label: `${scope} · ${name}`,
      detail: `#${placement.rank}`,
      tooltip: `英雄排名依据：${scope} ${name} #${placement.rank} · 熟练度 ${placement.experience.toLocaleString("zh-CN")}`,
      source: "hero-ranking",
    };
  }

  const streak = currentStreak(matches.slice(0, 20), true);
  if (streak >= 2) {
    return {
      icon: "🔥",
      label: "当前连胜",
      detail: `${streak} 场`,
      tooltip: `最近标准排位：当前 ${streak} 场连胜`,
      source: "win-streak",
    };
  }

  const mvpCount = matches.slice(0, 20).filter(isMvpMatch).length;
  if (mvpCount > 0) {
    return {
      icon: "★",
      label: "最近20场 MVP",
      detail: `×${mvpCount}`,
      tooltip: `最近20场可靠数据记录了 ${mvpCount} 次 MVP`,
      source: "mvp",
    };
  }

  const mastery = championMastery?.topChampions[0];
  if (mastery) {
    const name = championName(mastery.championId, championNames);
    return {
      icon: "◆",
      label: "英雄熟练度",
      detail: `${name} ${mastery.championLevel}级`,
      tooltip: `英雄熟练度依据：${name} ${mastery.championLevel}级 · ${mastery.championPoints.toLocaleString("zh-CN")} 点`,
      source: "mastery",
    };
  }

  const highestRank = [...ranked]
    .filter((entry) => entry.tier.toUpperCase() !== "NA")
    .sort((left, right) => rankValue(right.tier) - rankValue(left.tier))[0];
  if (highestRank) {
    return {
      icon: "◆",
      label: "最高段位",
      detail: `${highestRank.tier} ${highestRank.division}`,
      tooltip: `赛季段位依据：${highestRank.tier} ${highestRank.division} · ${highestRank.leaguePoints} LP`,
      source: "rank",
    };
  }

  return null;
}

export function currentStreak(matches: readonly RecentMatch[], target: boolean): number {
  let streak = 0;
  for (const match of matches) {
    if (match.win !== target) break;
    streak += 1;
  }
  return streak;
}

export function isMvpMatch(match: RecentMatch): boolean {
  const record = match as unknown as Record<string, unknown>;
  return record.mvp === true || record.isMvp === true || record.mvpAward === true;
}

function isIdentityRole(value: string): value is KnownMatchPosition {
  return identityRoles.includes(value as SummonerRole);
}

function emptyRoleCounts(): Record<SummonerRole, number> {
  return { TOP: 0, JUNGLE: 0, MIDDLE: 0, BOTTOM: 0, UTILITY: 0 };
}

function emptyRoleRates(): Record<SummonerRole, number> {
  return { TOP: 0, JUNGLE: 0, MIDDLE: 0, BOTTOM: 0, UTILITY: 0 };
}

function normalizeTimestamp(value: number): number {
  return value > 10_000_000_000 ? value : value * 1_000;
}

function matchKda(match: RecentMatch): number {
  return (match.kills + match.assists) / Math.max(1, match.deaths);
}

function average(values: readonly number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function normalize(value: number, max: number): number {
  return clamp(value / Math.max(1, max));
}

function normalizeInverse(value: number, max: number): number {
  return clamp(1 - value / Math.max(1, max));
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

const personaMeta: Record<SummonerPersonaKey, { label: string }> = {
  "team-guardian": { label: "团队守护者" },
  "team-engine": { label: "团队发动机" },
  carry: { label: "Carry核心" },
  "hero-specialist": { label: "英雄专精者" },
  versatile: { label: "全能补位" },
  stable: { label: "稳健上分" },
  "resource-controller": { label: "资源掌控者" },
};

function personaDescription(key: SummonerPersonaKey, metrics: {
  sampleSize: number;
  roleRates: Record<SummonerRole, number>;
  avgAssists: number;
  avgKillParticipation: number;
  avgKda: number;
  avgDeaths: number;
  avgDamageShare: number;
  mvpRate: number;
  winRate: number;
  topChampionUsageRate: number;
  distinctRoleCount: number;
  maxRoleRate: number;
  avgKills: number;
}): string {
  const pct = (value: number) => `${Math.round(value * 100)}%`;
  switch (key) {
    case "team-guardian":
      return `最近${metrics.sampleSize}场：辅助占比 ${pct(metrics.roleRates.UTILITY)}，平均助攻 ${metrics.avgAssists.toFixed(1)}，平均参团率 ${pct(metrics.avgKillParticipation)}`;
    case "team-engine":
      return `最近${metrics.sampleSize}场：平均参团率 ${pct(metrics.avgKillParticipation)}，平均助攻 ${metrics.avgAssists.toFixed(1)}，胜率 ${pct(metrics.winRate)}`;
    case "carry":
      return `最近${metrics.sampleSize}场：平均KDA ${metrics.avgKda.toFixed(1)}，平均伤害占比 ${pct(metrics.avgDamageShare)}，胜率 ${pct(metrics.winRate)}`;
    case "hero-specialist":
      return `最近${metrics.sampleSize}场：最高使用英雄占比 ${pct(metrics.topChampionUsageRate)}`;
    case "versatile":
      return `最近${metrics.sampleSize}场：有 ${metrics.distinctRoleCount} 个有效位置，最高位置占比 ${pct(metrics.maxRoleRate)}`;
    case "stable":
      return `最近${metrics.sampleSize}场：平均死亡 ${metrics.avgDeaths.toFixed(1)}，平均KDA ${metrics.avgKda.toFixed(1)}，胜率 ${pct(metrics.winRate)}`;
    case "resource-controller":
      return "可靠资源参与数据不足，暂不启用资源掌控者人格";
  }
}

function rankValue(tier: string): number {
  const values: Record<string, number> = {
    IRON: 1,
    BRONZE: 2,
    SILVER: 3,
    GOLD: 4,
    PLATINUM: 5,
    EMERALD: 6,
    DIAMOND: 7,
    MASTER: 8,
    GRANDMASTER: 9,
    CHALLENGER: 10,
  };
  return values[tier.toUpperCase()] ?? 0;
}
