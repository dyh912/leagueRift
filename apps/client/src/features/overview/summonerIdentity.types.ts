import type { FriendRankingEntry, HeroRankingResult, LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";

export type SummonerPersonaKey =
  | "team-guardian"
  | "team-engine"
  | "carry"
  | "hero-specialist"
  | "versatile"
  | "stable"
  | "resource-controller";

export type SummonerRole = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface RoleSummary {
  role: SummonerRole;
  games: number;
  percentage: number;
}

export interface ChampionUsageSummary {
  championId: number;
  championName: string;
  games: number;
  wins: number;
  winRate: number;
  kda?: number;
}

export interface SummonerPersona {
  key: SummonerPersonaKey;
  label: string;
  description: string;
  confidence: number;
}

export interface SummonerForm {
  key:
    | "hot-streak"
    | "hot"
    | "losing-streak"
    | "cold"
    | "steady"
    | "needs-adjustment";
  label: string;
  icon: string;
  winRate: number;
  games: number;
}

export interface SummonerHighlight {
  icon: string;
  label: string;
  detail: string;
  tooltip: string;
  source: "hero-ranking" | "win-streak" | "mvp" | "mastery" | "rank";
}

export interface SummonerIdentityCardViewModel {
  summonerKey: string;
  puuid: string;

  identity: {
    gameName: string;
    tagLine: string;
    profileIconId: number;
    summonerLevel: number;
  };

  persona: SummonerPersona | null;
  form: SummonerForm | null;
  roles: {
    primary: RoleSummary | null;
    secondary: RoleSummary | null;
  };
  champions: ChampionUsageSummary[];
  highlight: SummonerHighlight | null;
  sample: {
    matchCount: number;
    fromTime: number | null;
    toTime: number | null;
  };

  loading: boolean;
  partialLoading: boolean;
  error?: string;
}

export interface SummonerIdentityBuildInput {
  account: LeagueSnapshot["account"];
  ranked: FriendRankingEntry["ranked"];
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  championMastery?: LeagueSnapshot["championMastery"];
  heroRankings?: HeroRankingResult[];
  allowMockRanking?: boolean;
  now?: number;
}

export interface SummonerIdentityDebugSnapshot {
  puuid: string;
  sampleMatches: number;
  roleCounts: Record<SummonerRole, number>;
  championCounts: Record<string, number>;
  recentForm: {
    wins: number;
    losses: number;
    streak: number;
  };
  personaScores: Partial<Record<SummonerPersonaKey, number>>;
  selectedPersona: SummonerPersonaKey | null;
  highlightCandidates: string[];
}
