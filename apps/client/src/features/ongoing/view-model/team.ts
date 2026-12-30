import type { CurrentGameSnapshot, CurrentGameTeam } from "@leaguerift/game-bridge";
import type { PlayerOrderBy } from "../OngoingReadOnlyModel";
import {
  average,
  playerTag,
  positionOrder,
  sideFrom,
  teamIdFrom,
} from "./formatters";
import type {
  CurrentGamePlayerCardVM,
  CurrentGameTeamVM,
  PlayerTagVM,
} from "./types";

function teamTitle(team: CurrentGameTeam, side: "blue" | "red"): string {
  if (team.side.toLowerCase() === "lobby") return team.name || "房间";
  return side === "red" ? "红队" : "蓝队";
}

function teamPremadeLabels(team: CurrentGameTeam, snapshot: CurrentGameSnapshot): string[] {
  return snapshot.premadeGroups
    .filter((group) =>
      group.teamId === team.id
      && group.source === "party"
      && group.playerPuuids.length > 1,
    )
    .sort((left, right) => right.playerPuuids.length - left.playerPuuids.length || left.id.localeCompare(right.id))
    .map((group) => `${group.playerPuuids.length}黑`);
}

function buildTeamTags(
  team: CurrentGameTeam,
  players: CurrentGamePlayerCardVM[],
  snapshot: CurrentGameSnapshot,
): PlayerTagVM[] {
  const premadeLabels = teamPremadeLabels(team, snapshot);
  const tags: PlayerTagVM[] = [];
  const averageWinRate = average(
    players.map((player) => player.currentQueueWinRate?.winRate).filter((value): value is number => value !== undefined),
  );
  const averageScore = average(players.map((player) => player.score).filter((value) => value > 0));
  const corePlayer = players.slice().sort((left, right) => right.score - left.score)[0];

  if (premadeLabels.length) tags.push(playerTag("team-premade", premadeLabels.join(" / "), "premade", 92));
  if (averageWinRate !== undefined && averageWinRate >= 0.6) tags.push(playerTag("team-win", "队伍近期胜率高", "success", 84, "success"));
  if (averageWinRate !== undefined && averageWinRate <= 0.45) tags.push(playerTag("team-low", "队伍状态偏低", "warning", 82, "warning"));
  if (averageScore !== undefined && averageScore >= 22) tags.push(playerTag("team-score", "整体评分较高", "success", 78, "success"));
  if (corePlayer && corePlayer.score >= 22) tags.push(playerTag("team-core", `核心 ${corePlayer.gameName}`, "info", 66));
  if (players.some((player) => !player.currentQueueWinRate)) tags.push(playerTag("team-partial", "部分数据缺失", "warning", 48, "warning"));

  return tags.sort((left, right) => right.priority - left.priority);
}

function orderValue(
  player: CurrentGamePlayerCardVM,
  orderBy: PlayerOrderBy,
  snapshot: CurrentGameSnapshot,
): number | string {
  if (orderBy === "position") return positionOrder[player.position];
  if (orderBy === "premade-team") return player.tags.find((tag) => tag.type === "premade")?.label ?? "ZZ";
  if (orderBy === "leaguerift-score") return -player.score;
  if (orderBy === "win-rate") return -(player.currentQueueWinRate?.winRate ?? -1);
  if (orderBy === "kda") return -(player.kda ?? -1);
  if (snapshot.phase === "champ-select" || snapshot.phase === "ready-check") {
    return player.participantId ?? 99;
  }
  return positionOrder[player.position];
}

function sortPlayerCards(
  players: CurrentGamePlayerCardVM[],
  orderBy: PlayerOrderBy,
  snapshot: CurrentGameSnapshot,
): CurrentGamePlayerCardVM[] {
  return players
    .map((player, index) => ({ player, index }))
    .sort((left, right) => {
      const leftValue = orderValue(left.player, orderBy, snapshot);
      const rightValue = orderValue(right.player, orderBy, snapshot);
      if (typeof leftValue === "number" && typeof rightValue === "number") {
        return leftValue - rightValue || left.index - right.index;
      }
      return String(leftValue).localeCompare(String(rightValue), "zh-CN") || left.index - right.index;
    })
    .map((entry) => entry.player);
}

/** 按指定排序规则聚合构造实时对局整队视图模型 */
export function buildCurrentGameTeamVM({
  team,
  index,
  snapshot,
  players,
  orderBy,
}: {
  team: CurrentGameTeam;
  index: number;
  snapshot: CurrentGameSnapshot;
  players: CurrentGamePlayerCardVM[];
  orderBy: PlayerOrderBy;
}): CurrentGameTeamVM {
  const side = sideFrom(team, index);
  const orderedPlayers = sortPlayerCards(players, orderBy, snapshot);
  const loadedPlayers = orderedPlayers.filter((player) => player.currentQueueWinRate);
  return {
    id: team.id,
    side,
    teamId: teamIdFrom(team, index),
    title: teamTitle(team, side),
    loadedCount: loadedPlayers.length,
    players: orderedPlayers,
    tags: buildTeamTags(team, orderedPlayers, snapshot),
    summary: {
      winRate: average(loadedPlayers.map((player) => player.currentQueueWinRate?.winRate ?? 0)),
      kda: average(loadedPlayers.map((player) => player.kda ?? 0)),
      score: average(loadedPlayers.map((player) => player.score)),
      corePlayerName: loadedPlayers.slice().sort((left, right) => right.score - left.score)[0]?.gameName,
      premadeLabels: teamPremadeLabels(team, snapshot),
    },
  };
}
