export type ClassicJson = Record<string, unknown>;

function object(value: unknown): ClassicJson {
  return value && typeof value === "object" && !Array.isArray(value) ? value as ClassicJson : {};
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export interface ClassicParticipantViewModel {
  raw: ClassicJson;
  stats: ClassicJson;
  identity: ClassicJson;
  participantId: number;
  championId: number;
  teamId: number;
  teamPosition: string;
  riotId: string;
  puuid: string;
  spellIds: number[];
  runeIds: number[];
}

export function normalizeClassicParticipant(participant: ClassicJson): ClassicParticipantViewModel {
  const stats = object(participant.stats);
  const identity = object(participant.identity);
  const spellIds = [
    participant.spell1Id,
    participant.spell2Id,
    participant.summoner1Id,
    participant.summoner2Id,
    stats.spell1Id,
    stats.spell2Id,
    stats.summoner1Id,
    stats.summoner2Id,
  ].map(number).filter(Boolean);
  const runeIds = [0, 1, 2, 3, 4, 5]
    .map((index) => number(stats[`perk${index}`]))
    .filter(Boolean);
  const gameName = text(identity.gameName)
    || text(identity.summonerName)
    || text(participant.gameName)
    || text(participant.summonerName);
  const tagLine = text(identity.tagLine) || text(participant.tagLine);
  return {
    raw: participant,
    stats,
    identity,
    participantId: number(participant.participantId),
    championId: number(participant.championId),
    teamId: number(participant.teamId) || number(stats.teamId),
    teamPosition: text(participant.teamPosition) || text(stats.teamPosition),
    riotId: tagLine ? `${gameName} #${tagLine}` : gameName,
    puuid: text(participant.puuid) || text(identity.puuid),
    spellIds: [...new Set(spellIds)],
    runeIds: [...new Set(runeIds)],
  };
}
