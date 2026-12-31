import type { FriendRankingEntry } from "./player-and-gamedata";

export interface PlayerSearchProgress {
  results: FriendRankingEntry[];
  completed: number;
  total: number;
}

export interface PlayerSearchResponse {
  results: FriendRankingEntry[];
  notice?: string | null;
}

export interface PlayerSearchFriend {
  id: string;
  gameName: string;
  tagLine?: string | null;
  profileIconId?: number | null;
  availability: string;
  gameStatus: string;
  canSpectate: boolean;
}

export interface PlayerSearchFriends {
  platformId?: string | null;
  region?: string | null;
  entries: PlayerSearchFriend[];
}
