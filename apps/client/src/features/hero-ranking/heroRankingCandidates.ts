export const HERO_RANKING_CANDIDATE_LIMIT = 12;

export function buildHeroRankingCandidateIds(
  recentChampionIds: readonly number[],
  masteryChampionIds: readonly number[] = [],
  options: { currentChampionId?: number; verifiedWeGameChampionIds?: readonly number[]; limit?: number } = {},
): number[] {
  const ids: number[] = [];
  const seen = new Set<number>();
  const recent = recentChampionIds.slice(0, 20);
  const counts = new Map<number, number>();
  for (const id of recent) counts.set(id, (counts.get(id) ?? 0) + 1);
  const frequent = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || recent.indexOf(a) - recent.indexOf(b));
  const limit = Math.max(1, Math.min(HERO_RANKING_CANDIDATE_LIMIT, options.limit ?? HERO_RANKING_CANDIDATE_LIMIT));
  for (const championId of [options.currentChampionId ?? 0, ...frequent, ...recent, ...masteryChampionIds, ...(options.verifiedWeGameChampionIds ?? [])]) {
    if (!Number.isInteger(championId) || championId <= 0 || championId > 9999 || seen.has(championId)) continue;
    seen.add(championId);
    ids.push(championId);
    if (ids.length >= limit) break;
  }
  return ids;
}
