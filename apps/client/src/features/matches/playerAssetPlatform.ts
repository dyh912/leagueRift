import type { FriendRankingEntry } from "@leaguerift/game-bridge";

const supportedServers = new Set(["HN1", "HN10", "TJ100", "TJ101", "NJ100", "GZ100", "CQ100", "BGP2", "PBE", "PREPBE"]);

export function resolvePlayerAssetServerId(profile: Pick<FriendRankingEntry, "platformId">): string | undefined {
  const target = profile.platformId?.trim().toUpperCase();
  return target && supportedServers.has(target) ? target : undefined;
}
