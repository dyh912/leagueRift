type Json = Record<string, unknown>;
export type ChartMetric = "gold" | "cs" | "xp" | "damageDealt" | "damageTaken";
export const chartMetrics: Array<[ChartMetric, string]> = [
  ["gold", "金币"], ["cs", "补刀"], ["xp", "经验"],
  ["damageDealt", "英雄伤害"], ["damageTaken", "承受伤害"],
];
function object(value: unknown): Json {
  return value && typeof value === "object" ? value as Json : {};
}
function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
export function timelineMetricValue(frame: Json, participantId: number, metric: ChartMetric): number | undefined {
  const player = object(object(frame.participantFrames)[String(participantId)]);
  if (metric === "damageDealt" || metric === "damageTaken") {
    const damage = object(player.damageStats);
    return finite(damage[metric === "damageDealt" ? "totalDamageDoneToChampions" : "totalDamageTaken"]);
  }
  if (metric === "gold") return finite(player.totalGold) ?? 0;
  if (metric === "xp") return finite(player.xp) ?? 0;
  return (finite(player.minionsKilled) ?? 0) + (finite(player.jungleMinionsKilled) ?? 0);
}
export function timelineMetricAvailable(frames: Json[], participantIds: number[], metric: ChartMetric): boolean {
  if (metric !== "damageDealt" && metric !== "damageTaken") return true;
  return frames.length > 0 && participantIds.length > 0
    && frames.every((frame) => participantIds.every((id) => timelineMetricValue(frame, id, metric) !== undefined));
}
