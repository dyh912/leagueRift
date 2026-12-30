import type { MatchCoreDetail, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { normalizeClassicRunes } from "../matches/classic/model/normalizeClassicRunes";
import { readArenaAugmentIds } from "../matches/arena/resolveArenaAugments";
import {
  detailMatchPositionContext, detailTeamGroups, number, object, participantItemSlots,
  participantRoleBoundItem, participantSpells, participantsFor, rosterPlayerFromDetailParticipant,
  text,
} from "../matches/detail/MatchDetailShared";
import { participantPuuid, resolveParticipantRoles } from "../matches/jungleRoleResolver";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";

/** 对局归属方是被点击的历史玩家，而非本机或当前对局英雄。 */
export function ongoingMatchDetailVm(item: OngoingMatchHistoryItemVM, detail?: MatchCoreDetail | MatchDetail): RecentMatch | undefined {
  if (!detail || detail.gameId !== item.gameId || detail.gameSource !== item.source || !item.participantPuuid) return undefined;
  const participants = participantsFor(detail);
  const selected = participants.find((player) => participantPuuid(player) === item.participantPuuid);
  if (!selected) return undefined;
  const groups = detailTeamGroups(detail, participants);
  const allies = groups.find((group) => group.participants.includes(selected));
  if (!allies) return undefined;
  const game = object(detail.game);
  const stats = selected.stats;
  const runes = normalizeClassicRunes(selected, new Map());
  const roles = resolveParticipantRoles(allies.participants, detailMatchPositionContext(detail));
  const rosterFor = (group: typeof allies) => {
    const groupRoles = resolveParticipantRoles(group.participants, detailMatchPositionContext(detail));
    return group.participants.flatMap((player) => {
      const roster = rosterPlayerFromDetailParticipant(player, detail.platformId);
      return roster ? [{ ...roster,
        teamPosition: groupRoles.get(number(player.participantId)),
        playerSubteamId: group.playerSubteamId, subteamPlacement: group.subteamPlacement,
        teamIdentifier: group.teamIdentifier,
      }] : [];
    });
  };
  const allyRoster = rosterFor(allies);
  const enemyRoster = groups.filter((group) => group !== allies).flatMap(rosterFor);
  const teamKills = allies.participants.reduce((sum, player) => sum + number(player.stats.kills), 0);
  const teamDamage = allies.participants.reduce((sum, player) => sum + number(player.stats.totalDamageDealtToChampions), 0);
  const itemSlots = participantItemSlots(stats);
  return {
    gameId: item.gameId, historySource: item.source,
    queueId: number(game.queueId) || number(game.gameQueueConfigId) || item.queueId,
    queueName: text(game.queueName) || item.queueName,
    mapId: number(game.mapId) || item.mapId, gameMode: text(game.gameMode) || item.gameMode,
    gameType: text(game.gameType),
    gameModeMutators: Array.isArray(game.gameModeMutators) ? game.gameModeMutators.filter((value): value is string => typeof value === "string") : undefined,
    isCherrySubteam: allies.isCherrySubteam, isTwoTeam: !allies.isCherrySubteam,
    teamPosition: roles.get(number(selected.participantId)) ?? "UNKNOWN",
    championId: number(selected.championId), championLevel: number(stats.champLevel),
    teamIdentifier: allies.teamIdentifier, playerSubteamId: allies.playerSubteamId,
    subteamPlacement: allies.subteamPlacement,
    win: allies.isCherrySubteam ? allies.subteamPlacement === 1 : typeof stats.win === "boolean" ? stats.win : item.winResult === "win",
    kills: number(stats.kills), deaths: number(stats.deaths), assists: number(stats.assists),
    itemIds: itemSlots.map((slot) => slot.itemId), itemSlots,
    roleBoundItem: participantRoleBoundItem(selected),
    creepScore: number(stats.totalMinionsKilled) + number(stats.neutralMinionsKilled),
    damageToChampions: number(stats.totalDamageDealtToChampions), goldEarned: number(stats.goldEarned),
    visionScore: number(stats.visionScore), spellIds: participantSpells(selected),
    perkIds: [...runes.selected.map((rune) => rune.id), runes.statShards.offense, runes.statShards.flex, runes.statShards.defense].filter(Boolean),
    primaryStyleId: runes.primaryStyleId, subStyleId: runes.subStyleId,
    augmentIds: readArenaAugmentIds(selected),
    killParticipation: teamKills > 0 ? (number(stats.kills) + number(stats.assists)) / teamKills : 0,
    damageShare: teamDamage > 0 ? number(stats.totalDamageDealtToChampions) / teamDamage : 0,
    allyRoster, enemyRoster, allyChampionIds: allies.participants.map((player) => number(player.championId)),
    enemyChampionIds: groups.filter((group) => group !== allies).flatMap((group) => group.participants.map((player) => number(player.championId))),
    arenaTeams: allies.isCherrySubteam ? groups.map((group) => ({
      teamIdentifier: group.teamIdentifier, playerSubteamId: group.playerSubteamId,
      subteamPlacement: group.subteamPlacement, players: rosterFor(group),
    })) : undefined,
    durationSeconds: number(game.gameDuration), startedAt: number(game.gameCreation) || item.gameCreation,
  };
}
