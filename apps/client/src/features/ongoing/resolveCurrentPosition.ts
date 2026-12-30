export type LanePosition = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY" | "UNKNOWN";

export type CurrentPositionInput = {
  assignedPosition?: string | null;
  teamPosition?: string | null;
  individualPosition?: string | null;
  position?: string | null;
  spell1Id?: number | null;
  spell2Id?: number | null;
  spells?: Array<number | string> | null;
  fallbackByTeamOrder?: LanePosition | null;
};

const positionAliases: Record<string, LanePosition> = {
  TOP: "TOP",
  TOP_LANE: "TOP",
  JUNGLE: "JUNGLE",
  JGL: "JUNGLE",
  MIDDLE: "MIDDLE",
  MID: "MIDDLE",
  MID_LANE: "MIDDLE",
  BOTTOM: "BOTTOM",
  BOT: "BOTTOM",
  ADC: "BOTTOM",
  BOT_LANE: "BOTTOM",
  DUO_CARRY: "BOTTOM",
  UTILITY: "UTILITY",
  SUPPORT: "UTILITY",
  DUO_SUPPORT: "UTILITY",
  NONE: "UNKNOWN",
  UNSELECTED: "UNKNOWN",
  UNKNOWN: "UNKNOWN",
};

export function normalizePosition(raw?: string | null): LanePosition {
  const value = String(raw ?? "").trim().toUpperCase();
  if (!value) return "UNKNOWN";
  return positionAliases[value] ?? "UNKNOWN";
}

function spellNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function hasSmite(input: Pick<CurrentPositionInput, "spell1Id" | "spell2Id" | "spells">): boolean {
  return [
    input.spell1Id,
    input.spell2Id,
    ...(input.spells ?? []),
  ].map(spellNumber).includes(11);
}

export function resolveCurrentPosition(input: CurrentPositionInput): LanePosition {
  const explicitCandidates = [
    input.assignedPosition,
    input.teamPosition,
    input.individualPosition,
    input.position,
  ];

  for (const candidate of explicitCandidates) {
    const normalized = normalizePosition(candidate);
    if (normalized !== "UNKNOWN") return normalized;
  }

  if (hasSmite(input)) return "JUNGLE";
  return input.fallbackByTeamOrder ?? "UNKNOWN";
}

export function lanePositionText(position: LanePosition): string {
  switch (position) {
    case "TOP":
      return "上路";
    case "JUNGLE":
      return "打野";
    case "MIDDLE":
      return "中路";
    case "BOTTOM":
      return "下路";
    case "UTILITY":
      return "辅助";
    default:
      return "未识别分路";
  }
}

export function lanePositionShort(position: LanePosition): string {
  switch (position) {
    case "TOP":
      return "上";
    case "JUNGLE":
      return "野";
    case "MIDDLE":
      return "中";
    case "BOTTOM":
      return "下";
    case "UTILITY":
      return "辅";
    default:
      return "-";
  }
}
