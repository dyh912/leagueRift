export type TournamentGameType = "SOLO" | "FIVE_V_FIVE";

export type DraftMode =
  | "SOLO_NO_BAN"
  | "SOLO_APP_BP"
  | "FIVE_V_FIVE_NATIVE_BP"
  | "FIVE_V_FIVE_GLOBAL_BP";

export type SeriesType = "BO1" | "BO3" | "BO5";
export type DraftPhase = "WAITING" | "BAN" | "PICK" | "ASSIGN" | "COMPLETE";
export type DraftSide = "BLUE" | "RED";
export type GlobalBpCommitState = "NOT_APPLICABLE" | "STAGED" | "COMMITTED" | "ROLLED_BACK";

export interface DraftActionRecord {
  id: string;
  gameId: string;
  actionType: "BAN" | "PICK";
  side: DraftSide;
  playerId?: string;
  championId: number;
  order: number;
  completed: boolean;
  assignedPlayerId?: string;
  timestamp: number;
}

export interface TeamDraftPick {
  championId: number;
  side: DraftSide;
  pickOrder: number;
  assignedPlayerId?: string;
}

export interface TournamentDraftSession {
  id: string;
  seriesId: string;
  gameId: string;
  gameNo: number;
  mode: DraftMode;
  phase: DraftPhase;
  currentTurn: number;
  currentSide: DraftSide;
  banCountPerSide: number;
  bans: DraftActionRecord[];
  picks: TeamDraftPick[];
  inheritedDisabledChampionIds: number[];
  currentDisabledChampionIds: number[];
  globalBpCommitState: GlobalBpCommitState;
  allowMirrorPick: boolean;
  startedAt: number;
  completedAt?: number;
  updatedAt: number;
  turnDurationSeconds?: number;
  turnDeadlineAt?: number;
  clockRevision?: number;
  skippedBanTurns?: Array<{ turn: number; side: DraftSide; timestamp: number }>;
}
