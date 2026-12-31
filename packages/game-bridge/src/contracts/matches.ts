import type { CollectedAccount } from "./client-state";

/** 队列业务大类枚举 */
export type QueueCategory =
  | "ranked"
  | "normal"
  | "aram"
  | "arena"
  | "custom"
  | "bot"
  | "entertainment"
  | "practice"
  | "unknown";

/** 队列元数据来源 */
export type QueueSource = "sgp" | "lcu" | "cdragon" | "fallback";

/** 标准化后的队列元数据定义 */
export interface QueueMetadata {
  queueId: number;
  name?: string;
  description?: string;
  shortName?: string;
  mapId?: number;
  gameMode?: string;
  gameType?: string;
  gameTypeConfigId?: number;
  mapIconUri?: string;
  communityDragonName?: string;
  isEnabled?: boolean;
  isVisible?: boolean;
  isCustom?: boolean;
  isLimitedTimeQueue?: boolean;
  queueAvailability?: string;
  gameSelectPriority?: number;
  gameSelectCategory?: string;
  gameSelectModeGroup?: string;
  category?: QueueCategory;
  ranked?: boolean;
  source: QueueSource;
}

/** 标准化后的单场近期战绩摘要 */
export interface RecentMatch {
  damageTaken?: number;
  healing?: number;
  winResult?: "remake" | "abort";
  gameId: string;
  historySource?: "lcu" | "sgp";
  queueId: number;
  queueName?: string;
  queueDescription?: string;
  queueCategory?: QueueCategory;
  queueRanked?: boolean;
  queueSource?: QueueSource;
  gameTypeConfigId?: number;
  mapId: number;
  gameMode: string;
  isTwoTeam?: boolean;
  isCherrySubteam?: boolean;
  gameModeMutators?: string[] | null;
  gameType: string;
  teamPosition: string;
  championId: number;
  championLevel?: number;
  playerSubteamId?: number;
  subteamPlacement?: number;
  teamIdentifier?: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  itemIds: number[];
  itemSlots?: MatchItemSlot[];
  roleBoundItem?: number;
  creepScore: number;
  damageToChampions: number;
  goldEarned: number;
  visionScore: number;
  soloKills?: number;
  enemyMissingPings?: number;
  spellIds: number[];
  perkIds: number[];
  augmentIds: number[];
  primaryStyleId: number;
  subStyleId: number;
  killParticipation: number;
  damageShare: number;
  highlightTags?: MatchHighlightTag[];
  allyChampionIds: number[];
  enemyChampionIds: number[];
  allyRoster: MatchRosterPlayer[];
  enemyRoster: MatchRosterPlayer[];
  arenaTeams?: MatchRosterTeam[];
  durationSeconds: number;
  startedAt: number;
}

/** 对局高光勋章类型 */
export type MatchHighlightTagKind =
  | "penta" | "quadra" | "triple" | "double"
  | "damage-best" | "damage-team" | "taken-best" | "taken-team"
  | "heal-best" | "heal-team" | "tower-best" | "tower-team"
  | "shield-best" | "shield-team" | "solo" | "gold-best" | "gold-team"
  | "damage-gold-best" | "damage-gold-team" | "cs-best" | "cs-advantage"
  | "kills-best" | "kills-team" | "kp-best" | "kp-team" | "knock-up"
  | "cc-best" | "cc-team" | "tower-dive" | "under-tower";

/** 对局高光标签条目 */
export interface MatchHighlightTag {
  kind: MatchHighlightTagKind;
  count?: number;
  value?: number;
  rate?: number;
  priority: number;
}

/** 装备栏位槽位记录 */
export interface MatchItemSlot {
  itemId: number;
  slotIndex: number;
}

/** 战绩摘要中的参战玩家简要信息 */
export interface MatchRosterPlayer {
  platformId?: string;
  region?: string;
  participantId?: number;
  championId: number;
  puuid: string;
  gameName: string;
  tagLine?: string;
  profileIconId?: number;
  teamPosition?: string;
  teamId?: number;
  playerSubteamId?: number;
  subteamPlacement?: number;
  teamIdentifier?: string;
}

/** 斗魂竞技场等多阵营对局的队伍分组结构 */
export interface MatchRosterTeam {
  teamIdentifier: string;
  teamId?: number;
  playerSubteamId?: number;
  subteamPlacement?: number;
  players: MatchRosterPlayer[];
}

/** 玩家排位历史与历届赛季段位快照 */
export interface RankHistorySnapshot {
  platformId: string;
  puuid: string;
  ranked: CollectedAccount["ranked"];
  historical?: HistoricalRankEntry[];
  historyError?: string | null;
  collectedAt: string;
}

/** 单赛季历史段位条目 */
export interface HistoricalRankEntry {
  seasonId: string;
  queueType: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";
  tier?: string | null;
  division?: string | null;
  leaguePoints?: number | null;
  games?: number | null;
  wins?: number | null;
  losses?: number | null;
  status: "available" | "unranked";
  source: "wegame";
}

/** 分页战绩列表响应结构 */
export interface MatchHistoryPage {
  matches: RecentMatch[];
  begIndex: number;
  endIndex: number;
  hasMore: boolean;
}

/** 单局详情与时间线请求参数 */
export interface MatchDetailRequest {
  gameId: string;
  platformId?: string;
  puuid?: string;
  expectedSource?: "sgp" | "lcu";
  gameVersion?: string;
}

/** 包含对局主体与时间线的完整单局详情 */
export interface MatchDetail {
  gameId: string;
  platformId?: string;
  gameSource: "sgp" | "lcu" | "cache";
  timelineSource: "sgp" | "lcu" | "none";
  game: Record<string, unknown>;
  timeline: Record<string, unknown>;
}

/** 核心对局载荷；IPC 契约有意不包含时间线数据。 */
export interface MatchCoreDetail {
  gameId: string;
  platformId?: string;
  gameSource: "sgp" | "lcu" | "cache";
  game: Record<string, unknown>;
}

/** 独立按需加载的单局时间线载荷 */
export interface MatchTimelineDetail {
  gameId: string;
  timelineSource: "sgp" | "lcu" | "none";
  timeline: Record<string, unknown>;
}
