type Json = Record<string, unknown>;
const numeric = (v: unknown): number | undefined => typeof v === "number" && Number.isFinite(v) ? v : undefined;
export interface SkillLevelUpVM {
  slot: "Q" | "W" | "E" | "R";
  timestamp: number;
  level?: number;
  evolved: boolean;
}
export function skillLevelUps(events: Json[], participantId: number): SkillLevelUpVM[] {
  let level = 0;
  return events.filter((event) => event.type === "SKILL_LEVEL_UP" && Number(event.participantId) === participantId)
    .slice().sort((a,b) => Number(a.timestamp) - Number(b.timestamp)).flatMap((event) => {
      const slot = (["Q", "W", "E", "R"] as const)[Number(event.skillSlot) - 1];
      const timestamp = numeric(event.timestamp);
      if (!slot || timestamp === undefined) return [];
      const evolved = event.levelUpType === "EVOLVE";
      if (!evolved) level += 1;
      return [{ slot, timestamp, level: evolved ? undefined : level, evolved }];
    });
}
