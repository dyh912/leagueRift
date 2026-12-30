export function unrenderedNumericStats(stats: Record<string, unknown>, rendered: readonly string[]): string[] {
  const known = new Set(rendered);
  return Object.keys(stats).filter((key) => typeof stats[key] === "number" && Number.isFinite(stats[key]) && !known.has(key)).sort();
}
const reported = new Set<string>();
export function reportStatCoverage(stats: Record<string, unknown>, rendered: readonly string[]): void {
  if (!import.meta.env.DEV) return;
  const keys = unrenderedNumericStats(stats, rendered);
  const key = keys.join(",");
  if (keys.length && !reported.has(key)) {
    reported.add(key);
    console.debug("[GameData Rich Display] unrendered numeric stats keys", keys);
  }
}
