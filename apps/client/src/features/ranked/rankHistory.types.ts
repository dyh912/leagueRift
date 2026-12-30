export type RankQueueType = "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";

export type RankSeasonEra = "legacy" | "split" | "annual-season";

export interface RankSeasonKey {
  id: string;
  era: RankSeasonEra;
  year: number;
  legacySeason?: number;
  split?: number;
  annualSeason?: number;
  displayName: string;
  sortValue: number;
}

export type RankRecordStatus =
  | "available"
  | "unranked"
  | "not-found"
  | "queue-not-existed";

export type RankRecordSource =
  | "riot"
  | "lcu"
  | "sgp"
  | "wegame"
  | "external"
  | "leaguerift-archive";

export interface SeasonRankRecord {
  season: RankSeasonKey;
  queueType: RankQueueType;
  endTier?: string | null;
  endDivision?: string | null;
  endLp?: number | null;
  peakTier?: string | null;
  peakDivision?: string | null;
  peakLp?: number | null;
  games?: number | null;
  wins?: number | null;
  losses?: number | null;
  status: RankRecordStatus;
  source: RankRecordSource;
  recordedAt?: number;
}

/** 自动补齐的占位行不含 source，因为没有任何数据提供方返回过历史记录。 */
export type RankHistoryTimelineRow = Omit<SeasonRankRecord, "source"> & {
  source?: RankRecordSource;
};

export interface RankQueueHistoryState {
  status: "idle" | "loading" | "loaded" | "error";
  records: SeasonRankRecord[];
  timelineRows: RankHistoryTimelineRow[];
  lastUpdatedAt?: number;
  error?: string;
}

export const EMPTY_RANK_QUEUE_STATE: RankQueueHistoryState = {
  status: "idle",
  records: [],
  timelineRows: [],
};
