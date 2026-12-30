import {
  normalizeMatchPosition,
  participantHasSmite,
  resolveMatchPosition,
  type MatchPositionMatchContext,
  type ResolvedMatchPosition,
} from "../../shared/match/position/MatchPositionResolver";

type Json = Record<string, unknown>;

export type DetailParticipant = Json & {
  identity?: Json;
  stats?: Json;
  timeline?: Json;
};

export type JungleRoleResolveOptions = MatchPositionMatchContext;

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizePosition(value?: string): string {
  return normalizeMatchPosition(value);
}

export function participantId(participant: DetailParticipant): number {
  return number(participant.participantId);
}

export function participantTeamId(participant: DetailParticipant): number {
  return number(participant.teamId);
}

export function participantPuuid(participant: DetailParticipant): string {
  const identity = object(participant.identity);
  const player = object(identity.player);

  return text(participant.puuid)
    || text(participant.playerPuuid)
    || text(identity.puuid)
    || text(player.puuid);
}

export function participantSpells(participant: DetailParticipant): number[] {
  const stats = object(participant.stats);
  const direct = Array.isArray(participant.spellIds) ? participant.spellIds : [];

  return [
    ...direct,
    participant.spell1Id,
    participant.spell2Id,
    participant.summoner1Id,
    participant.summoner2Id,
    stats.spell1Id,
    stats.spell2Id,
    stats.summoner1Id,
    stats.summoner2Id,
  ]
    .map(number)
    .filter(Boolean);
}

export function hasSmite(participant: DetailParticipant): boolean {
  return participantHasSmite(participant);
}

const jungleRoleQuestItemIds = new Set([1204, 1205, 1209, 1210, 1211]);

function itemIds(participant: DetailParticipant): number[] {
  const stats = object(participant.stats);
  const direct = Array.isArray(participant.itemIds) ? participant.itemIds : [];
  const slotted = Array.from({ length: 12 }, (_, index) => stats[`item${index}`]);
  return [...direct, ...slotted]
    .map(number)
    .filter((itemId) => itemId > 0);
}

function hasJungleRoleQuestItem(participant: DetailParticipant): boolean {
  return itemIds(participant).some((itemId) => jungleRoleQuestItemIds.has(itemId));
}

function minionScore(participant: DetailParticipant): number {
  const stats = object(participant.stats);
  const laneMinions = number(stats.totalMinionsKilled);
  const jungleMinions = number(stats.neutralMinionsKilled);
  if (jungleMinions >= 60 && jungleMinions >= laneMinions) return 24;
  if (jungleMinions >= 30) return 12;
  return 0;
}

type ResolvedRoleEntry = {
  participant: DetailParticipant;
  participantId: number;
  resolved: ResolvedMatchPosition;
};

const standardRoles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;

function roleEvidenceScore(entry: ResolvedRoleEntry): number {
  const confidence = entry.resolved.confidence === "high"
    ? 300
    : entry.resolved.confidence === "medium"
      ? 200
      : 100;
  const source = {
    teamPosition: 70,
    individualPosition: 65,
    position: 60,
    roleQuestFallback: 55,
    teamFixup: 40,
    laneRole: 35,
    smiteFallback: 30,
    championFallback: 10,
    unknown: 0,
  }[entry.resolved.source];
  return confidence + source + minionScore(entry.participant);
}

function jungleCandidateScore(entry: ResolvedRoleEntry): number {
  let score = 0;
  if (hasSmite(entry.participant)) score += 100;
  if (hasJungleRoleQuestItem(entry.participant)) score += 100;
  if (entry.resolved.confidence === "high") score += 30;
  if (entry.resolved.confidence === "medium") score += 15;
  switch (entry.resolved.source) {
    case "teamPosition":
    case "individualPosition":
    case "position":
      score += 70;
      break;
    case "roleQuestFallback":
      score += 80;
      break;
    case "teamFixup":
      score += 50;
      break;
    case "laneRole":
      score += 20;
      break;
    case "smiteFallback":
      score += 60;
      break;
    default:
      break;
  }
  return score + minionScore(entry.participant);
}

function uniqueTeamJungle(entries: ResolvedRoleEntry[]): ResolvedRoleEntry | undefined {
  const candidates = entries
    .filter((entry) => entry.resolved.position === "JUNGLE")
    .map((entry) => ({ ...entry, score: jungleCandidateScore(entry) }))
    .sort((left, right) => right.score - left.score);
  if (!candidates.length) return undefined;
  if (candidates.length === 1) {
    return candidates[0].score >= 30 ? candidates[0] : undefined;
  }
  const [best, second] = candidates;
  if (best.score >= 90 && best.score > second.score) return best;
  return undefined;
}

export function rawParticipantPosition(participant: DetailParticipant): string {
  const timeline = object(participant.timeline);

  return text(participant.teamPosition)
    || text(participant.individualPosition)
    || text(participant.position)
    || text(participant.lane)
    || text(timeline.lane)
    || text(participant.role)
    || text(timeline.role);
}

export function resolveTeamJungle(
  participants: DetailParticipant[],
  options?: JungleRoleResolveOptions,
): DetailParticipant | undefined {
  const roles = resolveParticipantRoles(participants, options);
  return participants.find((participant) => roles.get(participantId(participant)) === "JUNGLE");
}

export function resolveParticipantRoles(
  participants: DetailParticipant[],
  options?: JungleRoleResolveOptions,
): Map<number, string> {
  const roles = new Map<number, string>();
  const teams = new Map<number, DetailParticipant[]>();

  for (const participant of participants) {
    const teamId = participantTeamId(participant);
    if (!teams.has(teamId)) teams.set(teamId, []);
    teams.get(teamId)?.push(participant);
  }

  for (const team of teams.values()) {
    const resolvedEntries = team.map((participant) => ({
      participant,
      participantId: participantId(participant),
      resolved: resolveMatchPosition(participant, team, options),
    }));
    const selectedJungle = uniqueTeamJungle(resolvedEntries);
    const selectedByRole = new Map<string, ResolvedRoleEntry>();

    if (selectedJungle) selectedByRole.set("JUNGLE", selectedJungle);
    for (const role of standardRoles.filter((item) => item !== "JUNGLE")) {
      const candidate = resolvedEntries
        .filter((entry) => entry.resolved.position === role)
        .sort((left, right) => roleEvidenceScore(right) - roleEvidenceScore(left))[0];
      if (candidate) selectedByRole.set(role, candidate);
    }

    const selectedIds = new Set([...selectedByRole.values()].map((entry) => entry.participantId));
    const unresolved = resolvedEntries.filter((entry) => !selectedIds.has(entry.participantId));
    const missingRoles = standardRoles.filter((role) => !selectedByRole.has(role));

    // 拳头历史战绩载荷有时会恰好缺失一条分路；当其余四个位置均已有据可查时，
    // 按确定性规则补齐该队剩余分路，
    // 避免在常规 5v5 对局中突兀地显示“未分路”。
    if (unresolved.length === missingRoles.length) {
      unresolved
        .sort((left, right) => left.participantId - right.participantId)
        .forEach((entry, index) => selectedByRole.set(missingRoles[index], entry));
    }

    for (const role of standardRoles) {
      const entry = selectedByRole.get(role);
      if (entry) roles.set(entry.participantId, role);
    }
    for (const entry of resolvedEntries) {
      if (!roles.has(entry.participantId)) roles.set(entry.participantId, "UNKNOWN");
    }
  }

  return roles;
}

export function isResolvedJungle(
  participant: DetailParticipant,
  resolvedRoles: Map<number, string>,
): boolean {
  return resolvedRoles.get(participantId(participant)) === "JUNGLE";
}
