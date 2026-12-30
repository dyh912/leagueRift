import type { CurrentGameSnapshot, MatchCoreDetail } from "@leaguerift/game-bridge";
import { array, detailMatchPositionContext, detailTeamGroups, number, object, overviewModeFor, participantsFor, participantSpells, playerName, text } from "../matches/detail/MatchDetailShared";
import { participantPuuid, resolveParticipantRoles } from "../matches/jungleRoleResolver";
import { resolveMatchPosition } from "../../shared/match/position/MatchPositionResolver";
import { readArenaAugmentIds } from "../matches/arena/resolveArenaAugments";

export interface OngoingAnalysisDraft {
  source: "match-history";
  sourceGameId: string;
  focusPuuid: string;
  createdAt: number;
  snapshot: CurrentGameSnapshot;
}

export function historicalDraftUnavailableReason(detail?: MatchCoreDetail): string | undefined {
  if (!detail) return "对局详情尚未加载";
  const participants = participantsFor(detail);
  const context = detailMatchPositionContext(detail);
  if (overviewModeFor(context, participants.some((player) => readArenaAugmentIds(player).length > 0)) !== "DEFAULT") {
    return "该模式暂不支持对局分析模拟";
  }
  if (!participants.length || !participants.some((player) => validDraftPuuid(participantPuuid(player)))) return "对局缺少有效玩家 PUUID";
  const groups = detailTeamGroups(detail, participants);
  if (groups.some((group) => group.participants.length > 5) || groups.reduce((sum, group) => sum + group.participants.length, 0) !== participants.length) {
    return "该模式暂不支持对局分析模拟";
  }
  return undefined;
}

function validDraftPuuid(puuid?: string): puuid is string {
  return Boolean(puuid && !puuid.startsWith("unknown-") && /^[A-Za-z0-9_-]{8,128}$/.test(puuid));
}

export function buildHistoricalMatchDraft(detail: MatchCoreDetail, focusPuuid?: string): OngoingAnalysisDraft | undefined {
  if (historicalDraftUnavailableReason(detail)) return undefined;
  const participants = participantsFor(detail);
  const focus = participants.map(participantPuuid).find((puuid) => validDraftPuuid(puuid) && puuid === focusPuuid)
    ?? participants.map(participantPuuid).find(validDraftPuuid)!;
  const game = object(detail.game);
  const context = detailMatchPositionContext(detail);
  const platformId = detail.platformId || text(game.platformId) || undefined;
  const createdAt = Date.now();
  const snapshot: CurrentGameSnapshot = {
    phase: "ready", gameId: detail.gameId, queueId: context.queueId,
    gameMode: text(game.gameMode), mapId: context.mapId, platformId,
    localPuuid: focus, premadeGroups: [], collectedAt: new Date(createdAt).toISOString(),
    teams: detailTeamGroups(detail, participants).map((group) => {
      const roles = resolveParticipantRoles(group.participants, context);
      return {
        id: group.teamIdentifier, name: group.label, side: group.teamId === 100 ? "blue" : "red",
        players: group.participants.map((player) => {
          const puuid = participantPuuid(player) ?? "";
          const perks = object(player.perks);
          const styles = array(perks.styles);
          const perkIds = [...new Set([
            ...Array.from({ length: 6 }, (_, index) => number(player.stats[`perk${index}`])),
            ...styles.flatMap((style) => array(style.selections).map((selection) => number(selection.perk))),
            ...Object.values(object(perks.statPerks)).map(number),
            ...Array.from({ length: 3 }, (_, index) => number(player.stats[`statPerk${index}`])),
            ...(Array.isArray(player.perkIds) ? player.perkIds.map(number) : []),
          ].filter(Boolean))];
          return {
            puuid, gameName: playerName(player), tagLine: text(player.identity.tagLine) || text(player.tagLine) || undefined,
            platformId, championId: number(player.championId), participantId: number(player.participantId),
            position: roles.get(number(player.participantId)) ?? resolveMatchPosition(player, group.participants, context).position,
            teamId: group.teamIdentifier, spellIds: participantSpells(player), perkIds,
            primaryStyleId: number(player.stats.perkPrimaryStyle) || number(styles[0]?.style) || undefined,
            subStyleId: number(player.stats.perkSubStyle) || number(styles[1]?.style) || undefined,
            isCurrentUser: puuid === focus, isFriend: false, privacy: "UNKNOWN" as const,
          };
        }),
      };
    }),
  };
  return { source: "match-history", sourceGameId: detail.gameId, focusPuuid: focus, createdAt, snapshot };
}

export function liveGameTakesPriority(phase?: string): boolean {
  return ["champ-select", "game-start", "in-game"].includes(phase ?? "");
}

export function effectiveOngoingSnapshot(live?: CurrentGameSnapshot, draft?: OngoingAnalysisDraft): CurrentGameSnapshot | undefined {
  return liveGameTakesPriority(live?.phase) ? live : draft?.snapshot ?? live;
}
