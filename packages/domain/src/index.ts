export type RankedQueue = "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";

export interface RankedSnapshot {
  id: string;
  gameAccountId: string;
  queue: RankedQueue;
  tier: string;
  division: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  source: "league-client" | "authorized-api" | "manual";
  collectedAt: string;
  collectorVersion?: string;
}

export interface MatchSummary {
  id: string;
  gameAccountId: string;
  queueId: number;
  championId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  durationSeconds: number;
  startedAt: string;
  collectedAt: string;
}

export type * from "./tournament-series.js";
