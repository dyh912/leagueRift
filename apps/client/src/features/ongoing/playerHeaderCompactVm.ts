export type HeaderLanePosition = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY" | "UNKNOWN";

export interface RankDisplayVM {
  queueType: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";
  tier: string;
  division: string;
  leaguePoints: number;
  text: string;
  iconUrl: string;
  fallbackIconUrl: string;
  shortText: string;
}

export interface PlayerHeaderCompactVM {
  puuid: string;
  gameName: string;
  tagLine?: string;
  displayName: string;
  profileIconId?: number;

  championId: number;
  championName: string;
  championIconUrl: string;
  championFallbackIconUrl: string;
  level?: number;

  soloRank: RankDisplayVM | null;
  flexRank: RankDisplayVM | null;
  profileStatus?: "loading" | "success" | "error";

  currentQueueStats: {
    winRate: number;
    wins: number;
    losses: number;
    total: number;
    winRateText: string;
  } | null;

  kda: {
    value: number;
    text: string;
  } | null;

  recentLaneIcons: Array<{
    position: HeaderLanePosition;
    iconUrl: string;
    fallbackIconUrl: string;
    title: string;
  }>;
}
