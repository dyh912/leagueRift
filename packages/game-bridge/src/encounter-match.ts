import type { MatchCoreDetail, MatchDetail } from "./index";

type Json = Record<string, unknown>;
export type EncounterMatchParticipant = {
  puuid: string;
  championId: number;
  lane?: string;
  teamIdentifier?: string;
  kills?: number;
  deaths?: number;
  assists?: number;
  win?: boolean;
  placement?: number;
};

const object = (value: unknown): Json => value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
const list = (value: unknown): Json[] => Array.isArray(value) ? value.map(object) : [];
const text = (value: unknown): string | undefined => typeof value === "string" && value.trim() ? value.trim() : undefined;
function numeric(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return undefined;
  const result = Number(value);
  return Number.isFinite(result) ? result : undefined;
}
function count(value: unknown): number | undefined {
  const result = numeric(value);
  return result !== undefined && Number.isInteger(result) && result >= 0 ? result : undefined;
}
function outcome(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return undefined;
  if (value.toUpperCase() === "WIN") return true;
  if (["FAIL", "LOSS"].includes(value.toUpperCase())) return false;
  return undefined;
}

/** 将 SGP 扁平字段与 LCU participant.stats 统一为可选字段模型；
 * 缺失的对局战斗数值保持缺失，仅含身份信息的载荷不视为有效战绩结果。 */
export function normalizeEncounterMatch(detail: MatchCoreDetail | MatchDetail) {
  let game = object(detail.game);
  for (let depth = 0; depth < 4 && !Array.isArray(game.participants); depth += 1) {
    const nested = [game.json, game.game, game.info].find(value => Object.keys(object(value)).length);
    if (!nested) break;
    game = object(nested);
  }
  const identities = new Map(list(game.participantIdentities).map(identity => [numeric(identity.participantId), identity]));
  const teams = new Map(list(game.teams).map(team => [numeric(team.teamId), outcome(team.win)]));
  const isArena = text(game.gameMode)?.toUpperCase() === "CHERRY" || numeric(game.mapId) === 30;
  const participants: EncounterMatchParticipant[] = list(game.participants).flatMap(participant => {
    const stats = object(participant.stats);
    const identity = identities.get(numeric(participant.participantId)) ?? {};
    const embeddedIdentity = object(participant.identity);
    const puuid = text(participant.puuid) ?? text(identity.puuid) ?? text(object(identity.player).puuid)
      ?? text(embeddedIdentity.puuid) ?? text(object(embeddedIdentity.player).puuid);
    if (!puuid) return [];
    const teamId = numeric(participant.teamId) ?? numeric(stats.teamId);
    const subteam = numeric(participant.playerSubteamId) ?? numeric(stats.playerSubteamId);
    const teamIdentifier = text(participant.teamIdentifier) ?? text(stats.teamIdentifier)
      ?? (isArena ? subteam && subteam > 0 ? `CHERRY-${subteam}` : undefined
        : teamId && teamId > 0 ? `TEAM-${teamId}` : undefined);
    return [{
      puuid,
      championId: count(participant.championId) ?? 0,
      lane: text(participant.teamPosition) ?? text(participant.individualPosition) ?? text(participant.position),
      teamIdentifier,
      kills: count(stats.kills) ?? count(participant.kills),
      deaths: count(stats.deaths) ?? count(participant.deaths),
      assists: count(stats.assists) ?? count(participant.assists),
      win: outcome(stats.win) ?? outcome(participant.win) ?? (!isArena ? teams.get(teamId) : undefined),
      placement: count(stats.subteamPlacement) ?? count(participant.subteamPlacement)
        ?? count(stats.placement) ?? count(participant.placement),
    }];
  });
  const rawTime = numeric(game.gameCreation) ?? numeric(game.gameStartTime) ?? numeric(game.gameStartTimestamp);
  return {
    gameId: text(game.gameId) ?? (numeric(game.gameId) !== undefined ? String(game.gameId) : detail.gameId),
    queueId: numeric(game.queueId) ?? numeric(game.gameQueueConfigId),
    gameMode: text(game.gameMode),
    mapId: numeric(game.mapId),
    isArena,
    startedAt: rawTime === undefined ? undefined : rawTime > 10_000_000_000 ? rawTime : rawTime * 1_000,
    hasAugments: list(game.participants).some(player => [player, object(player.stats)].some(fields => {
      const ids = [fields.augmentIds, fields.augments].flatMap(value => Array.isArray(value) ? value : []);
      for (let index = 1; index <= 6; index += 1) ids.push(fields[`playerAugment${index}`]);
      return ids.some(id => (numeric(id) ?? 0) > 0);
    })),
    participants,
  };
}

export function hasEncounterParticipantResult(player?: EncounterMatchParticipant): boolean {
  return Boolean(player && player.championId > 0
    && player.kills !== undefined && player.deaths !== undefined && player.assists !== undefined
    && (player.win !== undefined || (player.placement !== undefined && player.placement > 0)));
}
