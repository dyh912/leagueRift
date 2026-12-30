export type GameDataMissingReason =
  | "METADATA_NOT_FOUND" | "DESCRIPTION_NOT_FOUND" | "ABILITY_DETAIL_NOT_LOADED"
  | "LCU_UNAVAILABLE" | "CDRAGON_UNAVAILABLE" | "VERSION_MISMATCH" | "UNKNOWN_SPECIAL_MODE_ID" | "LOCALIZED_METADATA_UNAVAILABLE";

const reported = new Set<string>();
export function reportGameDataDiagnostic(reason: GameDataMissingReason, context: Record<string, unknown>): void {
  if (!import.meta.env.DEV) return;
  const key = JSON.stringify([reason, context]);
  if (reported.has(key)) return;
  reported.add(key);
  console.debug("[GameData Rich Display]", reason, context);
}
export function reportUnresolvedToken(token: string, context?: string): void {
  if (!import.meta.env.DEV) return;
  const key = `token:${context}:${token}`;
  if (reported.has(key)) return;
  reported.add(key);
  console.debug("[GameData Rich Display] unresolved token", { token, context });
}
