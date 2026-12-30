import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { isJungleSummary, normalizePuuidKey } from "../../jungleAnalysisRuntime";
import { isResolvedJungle, resolveParticipantRoles } from "../../jungleRoleResolver";
import { isSummonersRiftPositionContext, resolveMatchPosition } from "../../../../shared/match/position/MatchPositionResolver";
import { array, number, object, text } from "./junglePrimitives";
import type { DetailPlayer, Json, JungleRoleInput } from "./types";

export function normalizeJunglePosition(position?: string): string {
  switch ((position ?? "").toUpperCase()) {
    case "MID":
      return "MIDDLE";
    case "BOT":
    case "DUO_CARRY":
      return "BOTTOM";
    case "SUPPORT":
    case "DUO_SUPPORT":
      return "UTILITY";
    default:
      return (position ?? "").toUpperCase();
  }
}

function normalizedGameMode(gameMode?: string): string {
  return (gameMode ?? "").toUpperCase();
}

function normalizedGameType(gameType?: string): string {
  return (gameType ?? "").toUpperCase();
}

export function isExcludedJungleMode(gameMode?: string, gameType?: string): boolean {
  const mode = normalizedGameMode(gameMode);
  const type = normalizedGameType(gameType);
  return Boolean(mode && mode !== "CLASSIC")
    || Boolean(type && type !== "MATCHED_GAME");
}

export function isSummonersRiftJungle(input: JungleRoleInput): boolean {
  if (number(input.mapId) !== 11 || !isSummonersRiftPositionContext(input) || isExcludedJungleMode(input.gameMode, input.gameType)) {
    return false;
  }
  return resolveMatchPosition(input, undefined, input).position === "JUNGLE";
}

export function isSummonersRiftJungleMatch(match: RecentMatch): boolean {
  return isJungleSummary(match);
}

export function participantsFor(detail: MatchDetail): DetailPlayer[] {
  const game = object(detail.game);
  const identities = new Map(
    array(game.participantIdentities).map((identity) => [
      number(identity.participantId),
      object(identity.player),
    ]),
  );
  return array(game.participants).map((participant) => ({
    ...participant,
    identity: identities.get(number(participant.participantId)) ?? object(participant.identity),
    stats: object(participant.stats),
  } as DetailPlayer));
}

export function participantPuuid(participant: DetailPlayer): string {
  const identity = object(participant.identity);
  const player = object(identity.player);
  return text(participant.puuid)
    || text(participant.playerPuuid)
    || text(identity.puuid)
    || text(player.puuid);
}

export function samePuuid(left?: string, right?: string): boolean {
  return Boolean(left && right && normalizePuuidKey(left) === normalizePuuidKey(right));
}

function participantId(participant: Json): number {
  return number(participant.participantId);
}

export function participantTeamId(participant: Json): number {
  return number(participant.teamId);
}

function sameParticipant(left: Json, right: Json): boolean {
  const leftPuuid = participantPuuid(left as DetailPlayer);
  const rightPuuid = participantPuuid(right as DetailPlayer);
  if (samePuuid(leftPuuid, rightPuuid)) return true;
  return Boolean(
    participantId(left) &&
    participantId(left) === participantId(right) &&
    participantTeamId(left) === participantTeamId(right),
  );
}

export function detailContext(detail: MatchDetail, match?: RecentMatch): Required<Pick<JungleRoleInput, "mapId" | "gameMode" | "gameType">> {
  const game = object(detail.game);
  return {
    mapId: number(game.mapId) || match?.mapId || 0,
    gameMode: text(game.gameMode) || match?.gameMode || "",
    gameType: text(game.gameType) || match?.gameType || "",
  };
}

export function uniqueJungleParticipantsForContext(participants: DetailPlayer[], context: JungleRoleInput): DetailPlayer[] {
  if (number(context.mapId) !== 11 || isExcludedJungleMode(context.gameMode, context.gameType)) return [];
  const resolvedRoles = resolveParticipantRoles(participants, {
    mapId: context.mapId,
    gameMode: context.gameMode,
  });
  return participants
    .filter((participant) => isResolvedJungle(participant, resolvedRoles))
    .sort((left, right) => participantTeamId(left) - participantTeamId(right));
}

export function jungleDetailParticipants(detail: MatchDetail): DetailPlayer[] {
  return uniqueJungleParticipantsForContext(participantsFor(detail), detailContext(detail));
}

export function resolveJungleDetailParticipant(
  detail: MatchDetail,
  options: { puuid?: string; teamId?: number } = {},
): DetailPlayer | undefined {
  const jungles = jungleDetailParticipants(detail);
  if (options.puuid) {
    return jungles.find((participant) => samePuuid(participantPuuid(participant), options.puuid));
  }
  if (options.teamId) {
    return jungles.find((participant) => participantTeamId(participant) === options.teamId);
  }
  return jungles[0];
}

export function isJungleDetailParticipant(detail: MatchDetail, participant: Json): boolean {
  return jungleDetailParticipants(detail).some((jungle) => sameParticipant(jungle, participant));
}

export function selectJungleParticipant(
  detail: MatchDetail,
  context: JungleRoleInput,
  puuid?: string,
): DetailPlayer | undefined {
  const participants = participantsFor(detail);
  const jungles = uniqueJungleParticipantsForContext(participants, context);
  if (puuid) return jungles.find((participant) => samePuuid(participantPuuid(participant), puuid));
  return jungles[0];
}
