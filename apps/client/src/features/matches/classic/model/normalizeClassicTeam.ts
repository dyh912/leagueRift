import type { ClassicJson } from "./normalizeClassicParticipant";
import { normalizeClassicParticipant, type ClassicParticipantViewModel } from "./normalizeClassicParticipant";

export interface ClassicTeamViewModel {
  teamId: number;
  participants: ClassicParticipantViewModel[];
}

export function normalizeClassicTeam(participants: ClassicJson[], teamId: number): ClassicTeamViewModel {
  return {
    teamId,
    participants: participants
      .map(normalizeClassicParticipant)
      .filter((participant) => participant.teamId === teamId),
  };
}
