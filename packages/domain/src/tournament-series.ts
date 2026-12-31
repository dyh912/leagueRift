export type TournamentGameType = "SOLO" | "FIVE_V_FIVE";

export type DraftMode =
  | "SOLO_NO_BAN"
  | "SOLO_APP_BP"
  | "FIVE_V_FIVE_NATIVE_BP"
  | "FIVE_V_FIVE_GLOBAL_BP";

export type SeriesType = "BO1" | "BO3" | "BO5";

export type TournamentGameStatus =
  | "CREATED"
  | "CREATING_LOBBY"
  | "WAITING_PLAYERS"
  | "READY_FOR_DRAFT"
  | "DRAFTING"
  | "DRAFT_COMPLETE"
  | "SYNCING_CHAMPIONS"
  | "CHAMP_SELECT"
  | "STARTING"
  | "IN_GAME"
  | "WAITING_RESULT"
  | "RESULT_READY"
  | "CONFIRMED"
  | "REMAKE"
  | "CANCELLED";

export type DraftPhase = "WAITING" | "BAN" | "PICK" | "ASSIGN" | "COMPLETE";
export type DraftSide = "BLUE" | "RED";
export type GlobalBpCommitState = "NOT_APPLICABLE" | "STAGED" | "COMMITTED" | "ROLLED_BACK";

export interface SoloWinRules {
  killTarget?: number;
  firstTower?: boolean;
  csTarget?: number;
}

export type TournamentRole = "TOP" | "JUNGLE" | "MID" | "ADC" | "SUPPORT";

export type TournamentLobbySyncStage =
  | "IDLE"
  | "CREATING_LOBBY"
  | "INVITING_PLAYERS"
  | "WAITING_PLAYERS"
  | "STARTING_CHAMP_SELECT"
  | "IN_CHAMP_SELECT"
  | "IN_GAME";

export interface TournamentPlayerClientIdentity {
  summonerId: number;
  puuid?: string;
  platformId?: string;
  gameName?: string;
  tagLine?: string;
  gameflowPhase?: string;
  inLobby?: boolean;
  lobbyName?: string;
  updatedAt: string;
}

export interface TournamentPlayerSyncStatus {
  joinedLobby: boolean;
  side?: DraftSide;
  actualSlotIndex?: number;
  prepickedChampionId?: number;
  lockedChampionId?: number;
  lastError?: string;
  updatedAt: string;
}

export interface LcuLobbyBinding {
  gameId?: string;
  lobbyId?: string;
  lobbyName: string;
  lobbyPassword?: string;
  hostSummonerId?: number;
  stage?: TournamentLobbySyncStage;
  creatorPlayerId: string;
  status: "CREATING" | "CREATED" | "READY" | "CLOSED" | "UNKNOWN";
  gameMode?: string;
  mapId?: number;
  teamSize?: number;
  pickType?: string;
  rawLobbyJson?: unknown;
  createdAt: string;
  updatedAt: string;
}

export interface LcuCapabilities {
  lobbyRead: boolean;
  customLobbyCreate: boolean;
  lobbyMemberRead: boolean;
  champSelectRead: boolean;
  champSelectWrite: boolean;
  champSelectLock: boolean;
  gameflowRead: boolean;
  endOfGameRead: boolean;
  websocketEvents: boolean;
  diagnostics: Record<string, string>;
  checkedAt: string;
}

export interface TournamentSeries {
  id: string;
  tournamentId?: string;
  pairingId?: string;
  type: TournamentGameType;
  seriesType: SeriesType;
  draftMode: DraftMode;
  blueTeamId: string;
  redTeamId: string;
  blueScore: number;
  redScore: number;
  currentGameNo: number;
  status: "PENDING" | "RUNNING" | "FINISHED";
  usedChampionIds: number[];
  allowMirrorPick: boolean;
  soloBanCount?: 1 | 3 | 5;
  soloWinRules?: SoloWinRules;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentGame {
  id: string;
  seriesId: string;
  gameNo: number;
  status: TournamentGameStatus;
  lcuLobbyBinding?: LcuLobbyBinding;
  draftSessionId?: string;
  resultId?: string;
  blueScore?: number;
  redScore?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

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

export interface TournamentGamePlayer {
  id: string;
  gameId: string;
  playerId: string;
  displayName?: string;
  side: DraftSide;
  /** 模拟自定义房间中的位置序号（1~5，决定 BP 展示顺序与一键分配顺序） */
  slotIndex?: number;
  role?: TournamentRole;
  championId?: number;
  ready: boolean;
  /** 玩家桌面端上报的本机客户端身份快照（不含任何 LCU 凭据） */
  clientIdentity?: TournamentPlayerClientIdentity;
  /** 玩家桌面端自动进房、预选与锁定状态 */
  syncStatus?: TournamentPlayerSyncStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentParticipantResult {
  playerId: string;
  displayName?: string;
  side: DraftSide;
  championId?: number;
  win?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  gold?: number;
  damage?: number;
  spellIds?: number[];
  runeIds?: number[];
  itemIds?: number[];
}

export interface TournamentGameResult {
  id: string;
  gameId: string;
  winnerSide?: DraftSide;
  status: "COLLECTED" | "PENDING_REFEREE" | "CONFIRMED";
  durationSeconds?: number;
  firstBlood?: boolean;
  firstTower?: boolean;
  participants: TournamentParticipantResult[];
  rawLcuResultJson: unknown;
  collectedAt: string;
  confirmedAt?: string;
}

export interface TournamentSeriesUsedChampion {
  id: string;
  seriesId: string;
  gameNo: number;
  championId: number;
  side: DraftSide;
  playerId?: string;
  createdAt: string;
}
