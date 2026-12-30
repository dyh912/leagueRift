export type MatchPosition =
  | "TOP"
  | "JUNGLE"
  | "MIDDLE"
  | "BOTTOM"
  | "UTILITY"
  | "UNKNOWN";
export type KnownMatchPosition = Exclude<MatchPosition, "UNKNOWN">;

export interface ResolvedMatchPosition {
  position: MatchPosition;
  source:
    | "teamPosition"
    | "individualPosition"
    | "position"
    | "laneRole"
    | "teamFixup"
    | "roleQuestFallback"
    | "smiteFallback"
    | "championFallback"
    | "unknown";
  confidence: "high" | "medium" | "low";
  raw: {
    teamPosition?: string;
    individualPosition?: string;
    position?: string;
    lane?: string;
    role?: string;
    spell1Id?: number;
    spell2Id?: number;
    championId?: number;
    itemIds?: number[];
  };
}

type Json = Record<string, unknown>;

export interface MatchPositionMatchContext {
  gameId?: string | number;
  matchId?: string | number;
  gameVersion?: string;
  queueId?: number;
  mapId?: number;
  gameMode?: string;
  queueCategory?: string;
  queueName?: string;
  queueDescription?: string;
}

const knownPositions = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
type KnownPosition = typeof knownPositions[number];
const fallbackChampionPositions = new Map<number, MatchPosition>([
  [54, "TOP"],
  [64, "JUNGLE"],
]);
const specialQueueIds = new Set([
  900,
  1010,
  1020,
  1300,
  1400,
  1700,
  1710,
  1810,
  1820,
  1830,
  1840,
  1900,
  2400,
  3140,
]);
const specialGameModes = new Set([
  "ARAM",
  "ARURF",
  "CHERRY",
  "HEXTECH_ARAM",
  "NEXUSBLITZ",
  "ONEFORALL",
  "PRACTICETOOL",
  "STRAWBERRY",
  "ULTBOOK",
  "URF",
]);
const mismatchLogKeys = new Set<string>();
const roleQuestItemPositions = new Map<number, MatchPosition>([
  [1200, "TOP"],
  [1201, "MIDDLE"],
  [1202, "BOTTOM"],
  [1203, "UTILITY"],
  [1204, "JUNGLE"],
  [1205, "JUNGLE"],
  [1206, "MIDDLE"],
  [1207, "BOTTOM"],
  [1208, "UTILITY"],
  [1209, "JUNGLE"],
  [1210, "JUNGLE"],
  [1211, "JUNGLE"],
  [1220, "TOP"],
  [1221, "TOP"],
  [1222, "TOP"],
]);

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function number(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    const next = text(value).trim();
    if (next) return next;
  }
  return undefined;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    const next = number(value);
    if (next !== undefined) return next;
  }
  return undefined;
}

function spellFromArray(value: unknown, index: number): number | undefined {
  return Array.isArray(value) ? number(value[index]) : undefined;
}

function itemIdsFrom(value: Json): number[] {
  const direct = Array.isArray(value.itemIds)
    ? value.itemIds
        .map((itemId) => number(itemId))
        .filter((itemId): itemId is number => itemId !== undefined && itemId > 0)
    : [];
  const itemSlots = Array.isArray(value.itemSlots)
    ? value.itemSlots
        .map((slot) => number(object(slot).itemId))
        .filter((itemId): itemId is number => itemId !== undefined && itemId > 0)
    : [];
  const slotted = Array.from({ length: 12 }, (_, index) => number(value[`item${index}`]))
    .filter((itemId): itemId is number => itemId !== undefined && itemId > 0);
  return [...new Set([...direct, ...itemSlots, ...slotted])];
}

function rawParticipant(participant: unknown): ResolvedMatchPosition["raw"] {
  const root = object(participant);
  const stats = object(root.stats);
  const timeline = object(root.timeline);
  const itemIds = itemIdsFrom(root);
  const statItemIds = itemIdsFrom(stats);
  return {
    teamPosition: firstText(root.teamPosition, stats.teamPosition),
    individualPosition: firstText(root.individualPosition, stats.individualPosition),
    position: firstText(root.position, stats.position),
    lane: firstText(root.lane, timeline.lane, stats.lane),
    role: firstText(root.role, timeline.role, stats.role),
    spell1Id: firstNumber(root.spell1Id, root.summoner1Id, stats.spell1Id, stats.summoner1Id, spellFromArray(root.spellIds, 0)),
    spell2Id: firstNumber(root.spell2Id, root.summoner2Id, stats.spell2Id, stats.summoner2Id, spellFromArray(root.spellIds, 1)),
    championId: firstNumber(root.championId, stats.championId),
    itemIds: itemIds.length ? itemIds : statItemIds,
  };
}

function isKnownPosition(position: MatchPosition): position is KnownMatchPosition {
  return position !== "UNKNOWN";
}

export function normalizeMatchPosition(value?: unknown): MatchPosition {
  const normalized = text(value).trim().toUpperCase();
  switch (normalized) {
    case "TOP":
    case "TOP_LANE":
      return "TOP";
    case "JUNGLE":
    case "JGL":
    case "JUG":
      return "JUNGLE";
    case "MID":
    case "MID_LANE":
    case "MIDDLE":
      return "MIDDLE";
    case "ADC":
    case "BOT":
    case "BOT_LANE":
    case "BOTTOM":
    case "DUO_CARRY":
      return "BOTTOM";
    case "DUO_SUPPORT":
    case "SUPPORT":
    case "UTILITY":
      return "UTILITY";
    default:
      return "UNKNOWN";
  }
}

function directOfficialPosition(raw: ResolvedMatchPosition["raw"]): Pick<ResolvedMatchPosition, "position" | "source" | "confidence"> | undefined {
  const teamPosition = normalizeMatchPosition(raw.teamPosition);
  if (isKnownPosition(teamPosition)) {
    return { position: teamPosition, source: "teamPosition", confidence: "high" };
  }

  const position = normalizeMatchPosition(raw.position);
  if (isKnownPosition(position)) {
    return { position, source: "position", confidence: "high" };
  }

  return undefined;
}

export function pickSgpTeamPosition(participant: unknown): KnownMatchPosition | null {
  const position = directOfficialPosition(rawParticipant(participant))?.position;
  return position && isKnownPosition(position) ? position : null;
}

export function resolveMatchDisplayPosition(
  participant: unknown,
  match?: MatchPositionMatchContext,
): ResolvedMatchPosition {
  const raw = rawParticipant(participant);
  if (!isSummonersRiftPositionContext(match)) {
    return { position: "UNKNOWN", source: "unknown", confidence: "low", raw };
  }

  const official = directOfficialPosition(raw);
  return official
    ? { ...official, raw }
    : { position: "UNKNOWN", source: "unknown", confidence: "low", raw };
}

function officialPosition(raw: ResolvedMatchPosition["raw"]): Pick<ResolvedMatchPosition, "position" | "source" | "confidence"> | undefined {
  const teamPosition = normalizeMatchPosition(raw.teamPosition);
  const individualPosition = normalizeMatchPosition(raw.individualPosition);
  const role = normalizeMatchPosition(raw.role);
  const roleQuestPosition = roleQuestFallbackPosition(raw);
  if (teamPosition === "BOTTOM" && (individualPosition === "UTILITY" || role === "UTILITY")) {
    return { position: "UTILITY", source: individualPosition === "UTILITY" ? "individualPosition" : "laneRole", confidence: "high" };
  }
  if (teamPosition === "BOTTOM" && roleQuestPosition === "UTILITY") {
    return { position: "UTILITY", source: "roleQuestFallback", confidence: "medium" };
  }
  if (
    teamPosition !== "UNKNOWN"
    && individualPosition !== "UNKNOWN"
    && individualPosition !== teamPosition
    && roleQuestPosition === individualPosition
  ) {
    return { position: individualPosition, source: "individualPosition", confidence: "high" };
  }
  if (
    teamPosition !== "UNKNOWN"
    && roleQuestPosition !== "UNKNOWN"
    && roleQuestPosition !== teamPosition
    && individualPosition === "UNKNOWN"
    && role === "UNKNOWN"
  ) {
    return { position: roleQuestPosition, source: "roleQuestFallback", confidence: "medium" };
  }
  if (teamPosition !== "UNKNOWN") {
    return { position: teamPosition, source: "teamPosition", confidence: "high" };
  }

  if (individualPosition !== "UNKNOWN") {
    return { position: individualPosition, source: "individualPosition", confidence: "high" };
  }

  const position = normalizeMatchPosition(raw.position);
  if (position !== "UNKNOWN") {
    return { position, source: "position", confidence: "high" };
  }

  return undefined;
}

function laneRolePosition(raw: ResolvedMatchPosition["raw"]): MatchPosition {
  const lane = text(raw.lane).trim().toUpperCase();
  const role = text(raw.role).trim().toUpperCase();
  if (lane === "TOP") return "TOP";
  if (lane === "MID" || lane === "MIDDLE") return "MIDDLE";
  if (lane === "JUNGLE") return "JUNGLE";
  if (lane === "BOTTOM" && role === "DUO_CARRY") return "BOTTOM";
  if (lane === "BOTTOM" && role === "DUO_SUPPORT") return "UTILITY";
  if (lane === "BOT" && role === "SUPPORT") return "UTILITY";
  return "UNKNOWN";
}

function roleQuestFallbackPosition(raw: ResolvedMatchPosition["raw"]): MatchPosition {
  for (const itemId of raw.itemIds ?? []) {
    const position = roleQuestItemPositions.get(itemId);
    if (position) return position;
  }
  return "UNKNOWN";
}

function basePosition(participant: unknown, allowLaneRole: boolean): MatchPosition {
  const raw = rawParticipant(participant);
  const official = officialPosition(raw);
  if (official) return official.position;
  return allowLaneRole ? laneRolePosition(raw) : "UNKNOWN";
}

function participantId(participant: unknown): number | undefined {
  const root = object(participant);
  return firstNumber(root.participantId, root.participantID, root.id);
}

function sameParticipant(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  const leftId = participantId(left);
  const rightId = participantId(right);
  return leftId !== undefined && rightId !== undefined && leftId === rightId;
}

function teamFixupPosition(
  participant: unknown,
  teamParticipants: readonly unknown[] | undefined,
  allowLaneRole: boolean,
): MatchPosition {
  if (!teamParticipants || teamParticipants.length !== 5) return "UNKNOWN";

  const resolved = teamParticipants.map((teamParticipant) => ({
    participant: teamParticipant,
    position: basePosition(teamParticipant, allowLaneRole),
  }));
  const missing = resolved.filter((entry) => entry.position === "UNKNOWN");
  if (missing.length !== 1 || !sameParticipant(missing[0]?.participant, participant)) return "UNKNOWN";

  const found = new Set<KnownPosition>(
    resolved
      .map((entry) => entry.position)
      .filter((position): position is KnownPosition => position !== "UNKNOWN"),
  );
  if (found.size !== 4) return "UNKNOWN";
  return knownPositions.find((position) => !found.has(position)) ?? "UNKNOWN";
}

function normalizedGameMode(value: unknown): string {
  return text(value).trim().toUpperCase();
}

function normalizedQueueCategory(value: unknown): string {
  return text(value).trim().toLowerCase();
}

export function isSummonersRiftPositionContext(match?: MatchPositionMatchContext): boolean {
  if (!match) return true;

  const mapId = number(match.mapId);
  if (mapId !== undefined && mapId !== 11) return false;

  const mode = normalizedGameMode(match.gameMode);
  if (mode && specialGameModes.has(mode)) return false;

  const queueId = number(match.queueId);
  if (queueId !== undefined && specialQueueIds.has(queueId)) return false;

  const category = normalizedQueueCategory(match.queueCategory);
  if (["aram", "arena", "practice", "urf", "custom"].includes(category)) return false;

  return true;
}

function hasSmite(raw: ResolvedMatchPosition["raw"]): boolean {
  return raw.spell1Id === 11 || raw.spell2Id === 11;
}

export function participantHasSmite(participant: unknown): boolean {
  return hasSmite(rawParticipant(participant));
}

export function resolveMatchPosition(
  participant: unknown,
  teamParticipants?: readonly unknown[],
  match?: MatchPositionMatchContext,
): ResolvedMatchPosition {
  const raw = rawParticipant(participant);
  const official = officialPosition(raw);
  if (official) return { ...official, raw };

  const canInfer = isSummonersRiftPositionContext(match);
  if (!canInfer) return { position: "UNKNOWN", source: "unknown", confidence: "low", raw };

  const roleQuest = roleQuestFallbackPosition(raw);
  if (roleQuest !== "UNKNOWN") return { position: roleQuest, source: "roleQuestFallback", confidence: "medium", raw };

  const laneRole = laneRolePosition(raw);
  if (laneRole !== "UNKNOWN") return { position: laneRole, source: "laneRole", confidence: "medium", raw };

  const fixed = teamFixupPosition(participant, teamParticipants, true);
  if (fixed !== "UNKNOWN") return { position: fixed, source: "teamFixup", confidence: "medium", raw };

  if (hasSmite(raw)) return { position: "JUNGLE", source: "smiteFallback", confidence: "low", raw };

  const fallback = raw.championId ? fallbackChampionPositions.get(raw.championId) : undefined;
  if (fallback) return { position: fallback, source: "championFallback", confidence: "low", raw };

  return { position: "UNKNOWN", source: "unknown", confidence: "low", raw };
}

export function isJungleParticipant(
  participant: unknown,
  teamParticipants?: readonly unknown[],
  match?: MatchPositionMatchContext,
): boolean {
  if (!isSummonersRiftPositionContext(match)) return false;
  const resolved = resolveMatchPosition(participant, teamParticipants, match);
  return (resolved.position === "JUNGLE" && (resolved.confidence !== "low" || hasSmite(resolved.raw)))
    || (resolved.position === "UNKNOWN" && hasSmite(resolved.raw));
}

export function logPositionResolverMismatch({
  participant,
  match,
  resolved,
  oldPosition,
}: {
  participant: unknown;
  match?: MatchPositionMatchContext;
  resolved: ResolvedMatchPosition;
  oldPosition?: string;
}) {
  const oldNormalized = normalizeMatchPosition(oldPosition);
  if (oldNormalized === resolved.position) return;
  if (oldNormalized === "UNKNOWN" && resolved.position === "UNKNOWN") return;

  const root = object(participant);
  const stats = object(root.stats);
  const identity = object(root.identity);
  const player = object(identity.player);
  const matchId = text(match?.matchId) || text(match?.gameId);
  const participantKey = text(root.participantId) || text(root.puuid) || text(root.summonerName) || text(root.gameName);
  const key = [
    matchId,
    participantKey,
    resolved.position,
    resolved.source,
    oldNormalized,
  ].join("|");
  if (mismatchLogKeys.has(key)) return;
  mismatchLogKeys.add(key);

  console.warn("[PositionResolver mismatch]", {
    matchId,
    gameVersion: match?.gameVersion,
    queueId: match?.queueId,
    mapId: match?.mapId,
    gameMode: match?.gameMode,
    participantId: participantId(participant),
    championId: resolved.raw.championId,
    championName: text(root.championName) || text(stats.championName),
    summonerName: text(root.summonerName) || text(root.gameName) || text(identity.gameName) || text(player.gameName),
    "raw teamPosition": resolved.raw.teamPosition,
    "raw individualPosition": resolved.raw.individualPosition,
    "raw position": resolved.raw.position,
    "raw lane": resolved.raw.lane,
    "raw role": resolved.raw.role,
    spell1Id: resolved.raw.spell1Id,
    spell2Id: resolved.raw.spell2Id,
    itemIds: resolved.raw.itemIds,
    resolved: resolved.position,
    resolvedSource: resolved.source,
    oldPosition: oldPosition || "UNKNOWN",
  });
}
