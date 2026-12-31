import type { RecentMatch } from "./matches";
import type { CareerPrivacy } from "./client-state";
import type { ChampionMasterySummary, FriendRankingEntry } from "./player-and-gamedata";

/** 当前本机对局或选人阶段快照 */
export interface CurrentGameSnapshot {
  phase:
    | "ready"
    | "lobby"
    | "matchmaking"
    | "ready-check"
    | "champ-select"
    | "game-start"
    | "in-game"
    | "pre-end-of-game"
    | "end-of-game";
  gameId?: string;
  queueId?: number;
  queueName?: string;
  mapId?: number;
  mapName?: string;
  gameMode?: string;
  region?: string;
  platformId?: string;
  localPuuid: string;
  teams: CurrentGameTeam[];
  premadeGroups: CurrentGamePremadeGroup[];
  collectedAt: string;
}

/** 当前对局队伍分组 */
export interface CurrentGameTeam {
  id: string;
  name: string;
  side: "ally" | "enemy" | "blue" | "red" | "lobby" | string;
  players: CurrentGamePlayer[];
}

/** 当前对局中的单名参战玩家视图 */
export interface CurrentGamePlayer {
  platformId?: string;
  region?: string;
  puuid: string;
  summonerId?: number;
  gameName: string;
  tagLine?: string;
  summonerLevel?: number;
  profileIconId?: number;
  championId?: number;
  spellIds: number[];
  perkIds?: number[];
  primaryStyleId?: number;
  subStyleId?: number;
  position?: string;
  teamId: string;
  participantId?: number;
  premadeKey?: string;
  premadeGroupId?: string;
  isCurrentUser: boolean;
  isFriend: boolean;
  privacy: CareerPrivacy;
  ranked?: FriendRankingEntry["ranked"];
  championMastery?: ChampionMasterySummary["topChampions"];
  /** 本地玩家资料渐进式拉取状态。 */
  profileStatus?: "loading" | "success" | "error";
  stats?: CurrentGamePlayerStats;
  encounterInfo?: EncounterSummary;
  /** 仅限客户端使用的渐进状态，不会由本地游戏桥接层持久化。 */
  summaryStatus?: "idle" | "queued" | "loading" | "success" | "empty" | "error";
  summaryLoading?: boolean;
  summaryError?: string;
  summaryRequestedCount?: number;
  deepLoading?: boolean;
  deepError?: string;
}

/** 当前对局玩家近期战绩汇总统计 */
export interface CurrentGamePlayerStats {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  averageKda: number;
  averageKills: number;
  averageDeaths: number;
  averageAssists: number;
  averageDamage: number;
  averageGold: number;
  averageCs: number;
  champions: CurrentGameChampionUsage[];
  recent: CurrentGameRecentMatch[];
}

/** 批量拉取玩家对局摘要的单项结果 */
export interface PlayerSummaryResult {
  puuid: string;
  success: boolean;
  summary?: CurrentGamePlayerStats;
  error?: string;
}

/** 当前对局玩家近期常用英雄统计 */
export interface CurrentGameChampionUsage {
  championId: number;
  games: number;
  wins: number;
}

/** 同场历史队伍的有效总量，缺失字段不补零。 */
export interface HistoricalTeamTotals {
  size: number;
  kills?: number | null;
  damage?: number | null;
  damageTaken?: number | null;
  gold?: number | null;
  vision?: number | null;
}

/** 当前对局面板内嵌的近期单场简报 */
export interface CurrentGameRecentMatch {
  winResult?: "remake" | "abort";
  gameType?: string;
  queueCategory?: RecentMatch["queueCategory"];
  gameId: string;
  historySource?: "lcu" | "sgp";
  championId: number;
  queueId: number;
  gameMode?: string;
  mapId?: number;
  subteamPlacement?: number;
  teamPosition: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  damageToChampions: number;
  damageTaken?: number;
  healing?: number;
  killParticipation?: number;
  damageShare?: number;
  historicalTeam?: HistoricalTeamTotals;
  creepScore?: number;
  goldEarned?: number;
  durationSeconds?: number;
  visionScore?: number;
  soloKills?: number;
  enemyMissingPings?: number;
  spellIds?: number[];
  perkIds?: number[];
  primaryStyleId?: number;
  subStyleId?: number;
  startedAt: number;
  /** 本场同队玩家 PUUID 列表（用于开黑推断与零额外请求遭遇检测） */
  teammatePuuids?: string[];
  /** 本场敌方玩家 PUUID 列表（用于零额外请求遭遇检测） */
  opponentPuuids?: string[];
}

/** 远程实时对局查询状态 */
export type RemoteLiveGameState =
  | "checking"
  | "in-game"
  | "not-in-game"
  | "forbidden"
  | "unsupported"
  | "rate-limited"
  | "unavailable"
  | "error";

/** 远程实时对局信息来源 */
export type RemoteLiveGameSource = "sgp-spectator" | "lcu-self" | "lcu-presence";

/** 远程实时对局快照及观战能力判定 */
export interface RemoteLiveGameSnapshot {
  puuid: string;
  platformId: string;
  state: RemoteLiveGameState;
  source?: RemoteLiveGameSource;
  game?: RemoteLiveGame;
  spectate: {
    available: boolean;
    reason?: string;
  };
  errorCode?: string;
  checkedAt: string;
}

/** 远程实时对局阵容详情 */
export interface RemoteLiveGame {
  gameId: string;
  queueId?: number;
  queueName?: string;
  mapId?: number;
  mapName?: string;
  gameMode?: string;
  gameType?: string;
  gameStartTime?: number;
  gameLengthSeconds?: number;
  blueTeam: RemoteLiveGamePlayer[];
  redTeam: RemoteLiveGamePlayer[];
}

/** 远程实时对局中的单名参战玩家 */
export interface RemoteLiveGamePlayer {
  puuid: string;
  gameName?: string;
  tagLine?: string;
  profileIconId?: number;
  championId?: number;
  spellIds: number[];
  perkIds: number[];
  teamId: 100 | 200;
  position?: string;
  isCurrentUser?: boolean;
  isFriend?: boolean;
}

/** 启动本机客户端观战的执行结果 */
export interface SpectateLaunchResult {
  success: boolean;
  status: "launched" | "not-in-game" | "not-allowed" | "unsupported" | "client-unavailable" | "failed";
  message?: string;
}

/** 当前对局探测到的开黑小队分组 */
export interface CurrentGamePremadeGroup {
  id: string;
  teamId: string;
  source: "party" | string;
  playerPuuids: string[];
}

/** 历史同局相遇对局记录 */
export interface EncounteredGameRecord {
  id: number;
  gameId: string;
  targetPuuid: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  queueType?: string;
  encounteredAt: number;
  /** 供动态解析行使用的纯客户端提示；SQLite 持久化行省略该字段。 */
  relation?: "teammate" | "opponent";
}

/** 写入相遇记录时的参战者输入 */
export interface EncounterParticipantInput {
  puuid: string;
  teamId: string;
}

/** 写入单场同局相遇记录的完整输入 */
export interface EncounterGameInput {
  gameId: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  queueType?: string;
  encounteredAt: number;
  participants: EncounterParticipantInput[];
}

/** 历史相遇玩家聚合索引记录 */
export interface EncounteredPlayerRecord {
  targetPuuid: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  lastMetAt: number;
  updatedAt: number;
}

/** 相遇对局分页查询结果 */
export interface EncounterPage {
  data: EncounteredGameRecord[];
  page: number;
  pageSize: number;
  total: number;
}

/** 指定目标玩家的历史相遇摘要 */
export interface EncounterSummary {
  lastMetAt?: number;
  total: number;
  recentGames: EncounteredGameRecord[];
}

/** 同局相遇记录落库同步结果 */
export interface EncounterSyncResult {
  recordedCount: number;
  snapshotSaved: boolean;
}
