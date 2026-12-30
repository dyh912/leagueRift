import type { MatchCoreDetail, MatchDetail, MatchRosterPlayer } from "@leaguerift/game-bridge";
import { positionName } from "../../../../game-data";
import {
  isSummonersRiftPositionContext,
  type MatchPositionMatchContext,
} from "../../../../shared/match/position/MatchPositionResolver";
import { parseRiotDescription, richDescriptionText } from "../../../game-data/display/richDescription";
import { resolveGameDataAssetUri } from "../../../game-data/gameData.assets";
import { isArenaMatch } from "../../arena/resolveArenaAugments";
import { participantPuuid as resolvedParticipantPuuid } from "../../jungleRoleResolver";
import type { ItemSlotInput } from "../../roleQuestReward";
import { normalizeMatchParticipantIdentity } from "../matchParticipantIdentity";
import {
  cherryOverviewColumns,
  defaultOverviewColumns,
  kiwiOverviewColumns,
  type DetailPlayer,
  type DetailTeamGroup,
  type Json,
  type OverviewColumn,
  type OverviewMode,
} from "./constantsAndTypes";

// 单局详情数据解析、列模板、分队分组与时间线/雷达几何计算辅助函数。
export function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

export function array(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(object) : [];
}

export function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function percentNumber(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return "0%";
  const multiplier = 10 ** fractionDigits;
  const truncated = Math.trunc(value * multiplier) / multiplier;
  return `${new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: fractionDigits,
    minimumFractionDigits: 0,
  }).format(truncated)}%`;
}

export function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function cleanHtml(value: string): string {
  return richDescriptionText(parseRiotDescription(value, "legacy-text"));
}

export function perkIcon(path: string): string {
  const normalized = path
    .replace(/^\/lol-game-data\/assets\/v1\//, "")
    .replace(/^\/+/, "")
    .toLowerCase();
  return resolveGameDataAssetUri(normalized);
}

export function participantsFor(detail: MatchCoreDetail | MatchDetail): DetailPlayer[] {
  const game = object(detail.game);
  const identities = new Map(
    array(game.participantIdentities).map((identity) => [
      number(identity.participantId),
      object(identity.player),
    ]),
  );
  return array(game.participants).map((participant) => ({
    ...participant,
    identity: normalizeMatchParticipantIdentity(participant, identities.get(number(participant.participantId))),
    stats: object(participant.stats),
  } as DetailPlayer));
}

export function detailMatchPositionContext(detail: MatchCoreDetail | MatchDetail): MatchPositionMatchContext {
  const game = object(detail.game);
  return {
    gameId: detail.gameId,
    gameVersion: text(game.gameVersion) || text(game.gameVersionString),
    queueId: number(game.queueId) || number(game.gameQueueConfigId),
    mapId: number(game.mapId),
    gameMode: text(game.gameMode),
    queueCategory: text(game.queueCategory),
    queueName: text(game.queueName),
    queueDescription: text(game.queueDescription),
  };
}

export function isHextechAramContext(match: MatchPositionMatchContext, hasAugments: boolean): boolean {
  const mode = text(match.gameMode).toUpperCase();
  const category = text(match.queueCategory).toLowerCase();
  return number(match.queueId) === 2400
    || mode === "KIWI"
    || ((number(match.mapId) === 12 || mode === "ARAM" || category === "aram") && hasAugments);
}

export function overviewModeFor(match: MatchPositionMatchContext, hasAugments: boolean): OverviewMode {
  const mode = text(match.gameMode).toUpperCase();
  if (mode === "CHERRY" || isArenaMatch(match)) return "CHERRY";
  if (mode === "KIWI" || isHextechAramContext(match, hasAugments)) return "KIWI";
  return "DEFAULT";
}

export function overviewColumnsFor(mode: OverviewMode, showCreepScore: boolean, hasRoleBoundItem = false): OverviewColumn[] {
  const columns = mode === "KIWI"
    ? kiwiOverviewColumns
    : mode === "CHERRY"
      ? cherryOverviewColumns
      : defaultOverviewColumns;
  return (showCreepScore ? columns : columns.filter((column) => column.name !== "cs"))
    .map((column) => column.name === "items" && hasRoleBoundItem ? { ...column, width: "180px" } : column);
}

export function overviewGridTemplate(columns: OverviewColumn[]): string {
  return ["minmax(0, 1fr)", ...columns.map((column) => column.width)].join(" ");
}

export function overviewMinimumWidth(mode: OverviewMode, showCreepScore: boolean): string {
  if (mode === "CHERRY") return showCreepScore ? "872px" : "800px";
  if (mode === "KIWI") return "800px";
  return showCreepScore ? "830px" : "758px";
}

export function overviewPositionText(
  position: string,
  match: MatchPositionMatchContext,
  mode: OverviewMode,
): string {
  if (position && position !== "UNKNOWN") return positionName(position) || "未分路";
  if (mode === "KIWI" || mode === "CHERRY" || !isSummonersRiftPositionContext(match)) return "特殊模式";
  return "未分路";
}

export function playerName(participant: DetailPlayer): string {
  return text(participant.identity.gameName)
    || text(participant.identity.summonerName)
    || text(participant.gameName)
    || text(participant.summonerName)
    || `玩家 ${number(participant.participantId)}`;
}

export function playerRiotId(participant: DetailPlayer): string {
  const tagLine = text(participant.identity.tagLine) || text(participant.tagLine);
  return tagLine ? `${playerName(participant)} #${tagLine}` : playerName(participant);
}

export function rosterPlayerFromDetailParticipant(participant: DetailPlayer, platformId?: string): MatchRosterPlayer | undefined {
  const puuid = resolvedParticipantPuuid(participant);
  if (!puuid) return undefined;
  const profileIconId = number(participant.profileIcon)
    || number(participant.identity.profileIconId)
    || undefined;
  return {
    participantId: number(participant.participantId) || undefined,
    championId: number(participant.championId),
    puuid,
    platformId: text(participant.identity.platformId) || text(participant.identity.currentPlatformId)
      || text(participant.platformId) || text(participant.currentPlatformId) || platformId,
    region: text(participant.identity.region) || text(participant.region) || undefined,
    gameName: playerName(participant),
    tagLine: text(participant.identity.tagLine) || undefined,
    profileIconId,
    teamPosition: text(participant.teamPosition) || undefined,
    teamId: participantTeamId(participant),
  };
}

export function participantItemSlots(stats: Json): ItemSlotInput[] {
  return Array.from({ length: 7 }, (_, index) => ({
    itemId: number(stats[`item${index}`]),
    slotIndex: index,
  })).filter((slot) => slot.itemId > 0);
}

export function participantRoleBoundItem(participant: DetailPlayer): number {
  const stats = object(participant.stats);
  return number(participant.roleBoundItem) || number(stats.roleBoundItem);
}

export function participantSpells(participant: DetailPlayer): number[] {
  const stats = object(participant.stats);
  const spells = Array.isArray(participant.spells) ? participant.spells.map(number) : [];
  return [...new Set([
    ...spells,
    number(participant.spell1Id),
    number(participant.spell2Id),
    number(stats.spell1Id),
    number(stats.spell2Id),
    number(participant.summoner1Id),
    number(participant.summoner2Id),
    number(stats.summoner1Id),
    number(stats.summoner2Id),
  ].filter(Boolean))];
}

export function participantRunes(participant: DetailPlayer): number[] {
  return [
    number(participant.stats.perk0) || number(participant.stats.perkPrimaryStyle),
    number(participant.stats.perkSubStyle),
  ].filter(Boolean);
}

export function participantTeamId(participant: DetailPlayer): number | undefined {
  const stats = object(participant.stats);
  const teamId = number(participant.teamId) || number(stats.teamId);
  return teamId || undefined;
}

export function participantPlayerSubteamId(participant: DetailPlayer): number | undefined {
  const stats = object(participant.stats);
  const subteamId = number(participant.playerSubteamId) || number(stats.playerSubteamId);
  return subteamId || undefined;
}

export function participantSubteamPlacement(participant: DetailPlayer): number | undefined {
  const stats = object(participant.stats);
  const placement = number(participant.subteamPlacement) || number(stats.subteamPlacement);
  return placement || undefined;
}

export function participantTeamIdentifier(participant: DetailPlayer, isCherrySubteam: boolean): string {
  const stats = object(participant.stats);
  const direct = text(participant.teamIdentifier) || text(stats.teamIdentifier);
  if (direct) return direct;
  if (isCherrySubteam) return `CHERRY-${participantPlayerSubteamId(participant) ?? 0}`;
  return `TEAM-${participantTeamId(participant) ?? 0}`;
}

export function detailIsCherrySubteam(detail: MatchCoreDetail | MatchDetail): boolean {
  const game = object(detail.game);
  return text(game.gameMode).toUpperCase() === "CHERRY" || game.isCherrySubteam === true;
}

export function detailTeamGroups(detail: MatchCoreDetail | MatchDetail, participants: DetailPlayer[]): DetailTeamGroup[] {
  const isCherrySubteam = detailIsCherrySubteam(detail);
  if (!isCherrySubteam) {
    return [100, 200].map((teamId) => ({
      teamIdentifier: `TEAM-${teamId}`,
      teamId,
      label: teamId === 100 ? "蓝队" : "红队",
      isCherrySubteam: false,
      participants: participants.filter((participant) => participantTeamId(participant) === teamId),
    }));
  }

  const groups = new Map<string, DetailTeamGroup>();
  for (const participant of participants) {
    const teamIdentifier = participantTeamIdentifier(participant, true);
    const current = groups.get(teamIdentifier) ?? {
      teamIdentifier,
      teamId: participantTeamId(participant),
      playerSubteamId: participantPlayerSubteamId(participant),
      subteamPlacement: participantSubteamPlacement(participant),
      label: "斗魂子队",
      isCherrySubteam: true,
      participants: [],
    };
    current.participants.push(participant);
    current.subteamPlacement ??= participantSubteamPlacement(participant);
    current.playerSubteamId ??= participantPlayerSubteamId(participant);
    groups.set(teamIdentifier, current);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      label: group.subteamPlacement ? `第 ${group.subteamPlacement} 名` : group.teamIdentifier,
    }))
    .sort((left, right) =>
      (left.subteamPlacement ?? 999) - (right.subteamPlacement ?? 999)
      || (left.playerSubteamId ?? 999) - (right.playerSubteamId ?? 999)
      || left.teamIdentifier.localeCompare(right.teamIdentifier));
}

export function teamRecord(detail: MatchCoreDetail | MatchDetail, teamId: number): Json {
  return array(object(detail.game).teams).find((team) => number(team.teamId) === teamId) ?? {};
}

export function teamObjective(team: Json, key: string, legacyKey: string): number {
  return number(team[legacyKey]) || number(object(object(team.objectives)[key]).kills);
}

export function timelineFrames(detail: MatchDetail): Json[] {
  return array(object(detail.timeline).frames);
}

export function timelineEvents(detail: MatchDetail): Json[] {
  return timelineFrames(detail).flatMap((frame) => array(frame.events).map((event) => ({
    ...event,
    timestamp: number(event.timestamp) || number(frame.timestamp),
  } as Json)));
}

export function timeLabel(timestamp: unknown): string {
  const seconds = Math.floor(number(timestamp) / 1000);
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function mergeDetailContext(current: MatchDetail, details: MatchDetail[]): MatchDetail[] {
  return [current, ...details.filter((detail) => detail.gameId !== current.gameId)];
}

export function eventKey(event: Json): string {
  return [
    text(event.type),
    number(event.timestamp),
    number(event.killerId),
    number(event.victimId),
    text(event.monsterType),
    text(event.buildingType),
  ].join(":");
}

export function radarPoints(values: number[], radius: number, center = 112): string {
  return values.map((value, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / values.length;
    const scaled = radius * Math.max(0, Math.min(1, value));
    return `${center + Math.cos(angle) * scaled},${center + Math.sin(angle) * scaled}`;
  }).join(" ");
}
