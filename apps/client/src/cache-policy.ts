export type CacheResource =
  | "currentGame"
  | "playerProfile"
  | "matchSummary"
  | "matchDetails"
  | "timeline"
  | "staticData"
  | "jungleAnalysis";

export type CachePolicy = {
  ttlMs: number;
  immutableAfterCompletion?: boolean;
  notes: string;
};

/**
 * 客户端缓存有效期的单一事实来源。实时对局设置可以覆盖当前对局摘要的 TTL，
 * 但不可变的历史数据不得按页面各自衍生出不同的默认缓存时长。
 */
export const cachePolicies: Record<CacheResource, CachePolicy> = {
  currentGame: {
    ttlMs: 5_000,
    notes: "Live state is refreshed by the LCU runtime; this is only a short reuse window.",
  },
  playerProfile: {
    ttlMs: 10 * 60 * 1000,
    notes: "Profile identity changes infrequently and is safe to reuse between panels.",
  },
  matchSummary: {
    ttlMs: 5 * 60 * 1000,
    notes: "Recent summaries may change after a game completes.",
  },
  matchDetails: {
    ttlMs: 7 * 24 * 60 * 60 * 1000,
    immutableAfterCompletion: true,
    notes: "Completed match details are treated as immutable for the local cache window.",
  },
  timeline: {
    ttlMs: 7 * 24 * 60 * 60 * 1000,
    immutableAfterCompletion: true,
    notes: "Completed timelines are treated as immutable for the local cache window.",
  },
  staticData: {
    ttlMs: 24 * 60 * 60 * 1000,
    notes: "Static queue and game-data assets can be reused for a day.",
  },
  jungleAnalysis: {
    ttlMs: 30 * 60 * 1000,
    notes: "Analysis is derived from cached summaries/details and is safe to reuse briefly.",
  },
};

export function cacheTtl(resource: CacheResource): number {
  return cachePolicies[resource].ttlMs;
}
