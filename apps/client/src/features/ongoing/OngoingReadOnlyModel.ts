import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameSnapshot,
  CurrentGameTeam,
} from "@leaguerift/game-bridge";
import { positionName } from "../../game-data";
import {
  average,
  normalizeLane,
  playerTag,
  type InsightTag,
  type PlayerOrderBy,
  type ScoreTone,
} from "./readonly-model/settingsAndFormatters";

export * from "./readonly-model/settingsAndFormatters";

type PlayerInsight = {
  score: number;
  scoreTone: ScoreTone;
  tags: InsightTag[];
  form: string;
  winningStreak: number;
  losingStreak: number;
};

type TeamInsight = {
  loadedCount: number;
  averageWinRate?: number;
  averageKda?: number;
  averageScore?: number;
  premadeCount: number;
  corePlayer?: CurrentGamePlayer;
  tags: InsightTag[];
};

const positionOrder: Record<string, number> = {
  TOP: 1,
  JUNGLE: 2,
  MIDDLE: 3,
  BOTTOM: 4,
  UTILITY: 5,
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function scoreTone(score: number, stats?: CurrentGamePlayerStats): ScoreTone {
  if (!stats) return "unknown";
  if (score >= 26) return "hot";
  if (score >= 22) return "good";
  if (score >= 16) return "steady";
  return "cold";
}

function calcLeagueRiftScore(stats?: CurrentGamePlayerStats) {
  if (!stats) return 0;
  const kdaScore = Math.sqrt(Math.max(0, stats.averageKda)) * 3;
  const winRateScore = (stats.winRate - 0.5) * 14;
  const damageScore = clamp(stats.averageDamage / 26_000, 0, 1.2) * 8;
  const goldScore = clamp(stats.averageGold / 14_000, 0, 1.1) * 4;
  const csScore = clamp(stats.averageCs / 220, 0, 1.1) * 4;
  const sampleScore = clamp(stats.games / 20, 0.25, 1) * 2;
  const total = kdaScore + winRateScore + damageScore + goldScore + csScore + sampleScore;
  return Math.max(0, Math.round(total * 10) / 10);
}

function resultStreak(stats: CurrentGamePlayerStats | undefined, target: boolean) {
  if (!stats) return 0;
  let streak = 0;
  for (const match of stats.recent) {
    if (match.win !== target) break;
    streak += 1;
  }
  return streak;
}

function recentForm(stats?: CurrentGamePlayerStats) {
  return stats?.recent.length
    ? stats.recent.slice(0, 5).map((match) => (match.win ? "W" : "L")).join("")
    : "-----";
}

/** 计算单名玩家的综合评分、状态趋势与特征标签洞察 */
export function buildPlayerInsight(player: CurrentGamePlayer): PlayerInsight {
  const stats = player.stats;
  const score = calcLeagueRiftScore(stats);
  const winningStreak = resultStreak(stats, true);
  const losingStreak = resultStreak(stats, false);
  const tags: InsightTag[] = [];
  const laneLabel = player.position ? positionName(player.position) : "";

  if (player.isCurrentUser) tags.push(playerTag("self", "自己", "info", 100));
  if (player.isFriend) tags.push(playerTag("friend", "好友", "info", 92));
  if (player.premadeGroupId) tags.push(playerTag("premade", `小队 ${player.premadeGroupId}`, "special", 90));
  if (laneLabel) tags.push(playerTag("lane", laneLabel, "info", 48));

  if (!stats) {
    tags.push(playerTag("missing", "战绩未返回", "warning", 70, "客户端或接口暂时没有返回该玩家近期战绩"));
  } else {
    if (score >= 26 && stats.games >= 8) {
      tags.push(playerTag("score-hot", "状态爆炸", "special", 96));
    } else if (score >= 22 && stats.games >= 5) {
      tags.push(playerTag("score-good", "表现优秀", "success", 88));
    }
    if (winningStreak >= 3) tags.push(playerTag("win-streak", `${winningStreak} 连胜`, "success", 86));
    if (losingStreak >= 3) tags.push(playerTag("lose-streak", `${losingStreak} 连败`, "danger", 86));
    if (stats.winRate >= 0.65 && stats.games >= 8) tags.push(playerTag("high-win", "近期高胜率", "success", 76));
    if (stats.winRate <= 0.4 && stats.games >= 8) tags.push(playerTag("low-win", "近期低胜率", "warning", 74));
    if (stats.averageKda >= 4 && stats.games >= 5) tags.push(playerTag("high-kda", "高 KDA", "success", 68));
    if (stats.averageDamage >= 25_000 && stats.games >= 5) tags.push(playerTag("high-damage", "高伤害", "special", 64));
    if (stats.games < 5) tags.push(playerTag("low-sample", "样本较少", "warning", 52));
  }

  return {
    score,
    scoreTone: scoreTone(score, stats),
    tags: tags.sort((left, right) => right.priority - left.priority),
    form: recentForm(stats),
    winningStreak,
    losingStreak,
  };
}

/** 汇总整支队伍的近期胜率、输出核心、开黑情况与标签洞察 */
export function buildTeamInsight(team: CurrentGameTeam, snapshot: CurrentGameSnapshot): TeamInsight {
  const playersWithStats = team.players.filter((player) => player.stats);
  const stats = playersWithStats.map((player) => player.stats!) as CurrentGamePlayerStats[];
  const scores = playersWithStats.map((player) => calcLeagueRiftScore(player.stats));
  const premadeGroups = snapshot.premadeGroups.filter((group) =>
    group.teamId === team.id && group.source === "party" && group.playerPuuids.length > 1,
  );
  const premadeCount = premadeGroups.length;
  const averageWinRate = average(stats.map((item) => item.winRate));
  const averageKda = average(stats.map((item) => item.averageKda));
  const averageScore = average(scores);
  const corePlayer = playersWithStats
    .slice()
    .sort((left, right) => (right.stats?.averageDamage ?? 0) - (left.stats?.averageDamage ?? 0))[0];
  const tags: InsightTag[] = [];

  if (premadeCount) {
    tags.push(playerTag(
      "team-premade",
      premadeGroups
        .sort((left, right) => right.playerPuuids.length - left.playerPuuids.length || left.id.localeCompare(right.id))
        .map((group) => `${group.playerPuuids.length}黑`)
        .join(" / "),
      "special",
      92,
    ));
  }
  if (averageWinRate !== undefined && averageWinRate >= 0.6) tags.push(playerTag("team-win", "队伍近期胜率高", "success", 84));
  if (averageWinRate !== undefined && averageWinRate <= 0.45) tags.push(playerTag("team-low", "队伍状态偏低", "warning", 82));
  if (averageScore !== undefined && averageScore >= 22) tags.push(playerTag("team-score", "整体评分较高", "success", 78));
  if (corePlayer?.stats && corePlayer.stats.averageDamage >= 24_000) tags.push(playerTag("team-core", `输出核心 ${corePlayer.gameName}`, "info", 66));
  if (playersWithStats.length < team.players.length) tags.push(playerTag("team-partial", "部分数据缺失", "warning", 48));

  return {
    loadedCount: playersWithStats.length,
    averageWinRate,
    averageKda,
    averageScore,
    premadeCount,
    corePlayer,
    tags: tags.sort((left, right) => right.priority - left.priority),
  };
}

function orderValue(player: CurrentGamePlayer, orderBy: PlayerOrderBy): number | string {
  const stats = player.stats;
  if (orderBy === "position") return positionOrder[normalizeLane(player.position) || ""] ?? 99;
  if (orderBy === "premade-team") return player.premadeGroupId ?? "ZZ";
  if (orderBy === "leaguerift-score") return -calcLeagueRiftScore(stats);
  if (orderBy === "win-rate") return -(stats?.winRate ?? -1);
  if (orderBy === "kda") return -(stats?.averageKda ?? -1);
  return player.participantId ?? 99;
}

/** 按用户选择的排序策略稳定重排玩家列表 */
export function sortPlayers(players: CurrentGamePlayer[], orderBy: PlayerOrderBy) {
  return players
    .map((player, index) => ({ player, index }))
    .sort((left, right) => {
      const leftValue = orderValue(left.player, orderBy);
      const rightValue = orderValue(right.player, orderBy);
      if (typeof leftValue === "number" && typeof rightValue === "number") {
        return leftValue - rightValue || left.index - right.index;
      }
      return String(leftValue).localeCompare(String(rightValue), "zh-CN") || left.index - right.index;
    })
    .map((entry) => entry.player);
}

/** 解析当前详情侧栏选中的玩家（默认回退到当前账号或首位玩家） */
export function findSelectedPlayer(snapshot: CurrentGameSnapshot | undefined, selectedPuuid: string) {
  const players = snapshot?.teams.flatMap((team) => team.players) ?? [];
  return players.find((player) => player.puuid === selectedPuuid)
    ?? players.find((player) => player.isCurrentUser || player.puuid === snapshot?.localPuuid)
    ?? players[0];
}
