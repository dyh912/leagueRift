import {
  normalizeMatchPosition,
  type MatchPosition,
} from "../../shared/match/position/MatchPositionResolver";

export const matchLaneOrder = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;

const laneOrderIndex = new Map<MatchPosition, number>(
  matchLaneOrder.map((position, index) => [position, index]),
);

export function matchLaneOrderValue(position?: string): number {
  return laneOrderIndex.get(normalizeMatchPosition(position)) ?? matchLaneOrder.length;
}

export function orderMatchParticipants<T>(
  participants: readonly T[],
  positionFor: (participant: T, index: number) => string | undefined,
): T[] {
  return participants
    .map((participant, index) => ({
      participant,
      index,
      order: matchLaneOrderValue(positionFor(participant, index)),
    }))
    .sort((left, right) => left.order - right.order || left.index - right.index)
    .map((entry) => entry.participant);
}
