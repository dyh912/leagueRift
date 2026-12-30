import type { CareerPrivacy, CareerPrivacySource, CollectedAccount } from "./client-state";
import type { RecentMatch } from "./matches";

/** 本机英雄联盟好友基础状态 */
export interface LeagueFriend {
  id: string;
  gameName: string;
  availability: string;
  gameStatus: string;
}

/** 英雄熟练度排行范围（大区/国服） */
export type HeroRankingScope = "server" | "national";

/** 英雄排行查询状态 */
export type HeroRankingStatus = "available" | "not-found" | "unavailable";

/** 英雄排行不可用原因码 */
export type HeroRankingReason =
  | "session-required"
  | "session-expired"
  | "verification-required"
  | "timeout"
  | "unauthorized"
  | "rate-limited"
  | "upstream"
  | "schema-changed"
  | "unsupported-region";

/** 单条英雄熟练度排名席位 */
export interface HeroRankingPlacement {
  scope: HeroRankingScope;
  scopeLabel: string;
  areaId: number;
  rank: number;
  experience: number;
  games: number;
  wins: number;
}

/**
 * 用于已确认的 WeGame 英雄熟练度排行的稳定本地 ViewModel。
 * 有意不包含任何 URL、原始响应、Cookie、令牌或会话信息。
 */
export interface HeroRankingResult {
  status: HeroRankingStatus;
  source: "wegame" | "leaguerift" | "mock";
  championId: number;
  region?: string;
  placements: HeroRankingPlacement[];
  reason?: HeroRankingReason;
  cache?: { hit: boolean; ageSeconds?: number };
  checkedAt?: string;
}

/** 本机 WeGame 会话状态诊断 */
export interface WeGameSessionStatus {
  available: boolean;
  brokerReady: boolean;
  ageSeconds?: number;
}

/** 英雄熟练度排行缓存诊断统计 */
export interface HeroRankingDiagnostics {
  cachedPages: number;
  negativeEntries: number;
  lastResult?: HeroRankingResult;
}

/** 好友榜或搜索目标的标准化召唤师档案条目 */
export interface FriendRankingEntry {
  id: string;
  gameName: string;
  tagLine?: string;
  profileIconId?: number;
  /** 仅在从真实召唤师资料解析得到时存在。 */
  summonerLevel?: number;
  region?: string;
  platformId?: string;
  availability: string;
  gameStatus: string;
  isCurrentUser: boolean;
  privacy: CareerPrivacy;
  privacySource: CareerPrivacySource;
  ranked: Array<
    Omit<CollectedAccount["ranked"][number], "losses"> & {
      losses?: number | null;
    }
  >;
  /** 本地排位信息请求是否成功；旧版桥接层可能缺省此字段。 */
  rankedStatus?: "success" | "error" | null;
  /** 当该资料仅来源于榜单且无 LCU/SGP 战绩数据源时为 false。 */
  matchHistoryAvailable?: boolean;
  assets?: AccountAssets;
  championMastery?: ChampionMasterySummary;
  /** 由本地数据源提供的用于榜单查询的英雄 ID 列表。 */
  heroRankingCandidates?: number[];
  heroRanking?: HeroRankingResult;
}

/** 好友排行榜快照集合 */
export interface FriendRankings {
  entries: FriendRankingEntry[];
  updatedAt: string;
}

/** 英雄静态元数据 */
export interface ChampionMetadata {
  id: number;
  name: string;
  alias: string;
  iconPath?: string;
  [key: string]: unknown;
}

/** 通用静态游戏数据条目（装备、技能、强化符文、地图等） */
export interface GameDataMetadata {
  id: number;
  name?: string;
  description?: string;
  shortDesc?: string;
  longDesc?: string;
  iconPath?: string;
  price?: number;
  priceTotal?: number;
  from?: number[];
  to?: number[];
  [key: string]: unknown;
}

/** 符文静态元数据 */
export interface PerkMetadata extends GameDataMetadata {
  id: number;
  name: string;
  shortDesc: string;
  longDesc: string;
  iconPath: string;
}

/** 当前账号藏品数量统计 */
export interface AccountAssets {
  champions?: number;
  skins?: number;
  chromas?: number;
  wardSkins?: number;
  profileIcons?: number;
  emotes?: number;
}

/** 玩家藏品摘要拉取状态 */
export type PlayerAssetsStatus = "idle" | "waiting-token" | "loading" | "success" | "unavailable" | "error";

/** 玩家藏品摘要错误码 */
export type PlayerAssetsErrorCode =
  | "PLAYER_PLATFORM_UNKNOWN"
  | "ASSET_HTTP_401"
  | "ASSET_HTTP_403"
  | "ASSET_HTTP_404"
  | "ASSET_INVALID_JSON"
  | "ASSET_MISSING_PLAYER_CHALLENGES"
  | "ASSET_CHALLENGES_EMPTY"
  | "ASSET_IDS_NOT_FOUND"
  | "ASSET_VALUE_INVALID"
  | "ASSET_TOKEN_UNAVAILABLE"
  | "TOKEN_NOT_READY"
  | "SGP_SERVER_UNAVAILABLE"
  | "TOKEN_EXPIRED"
  | "REQUEST_REJECTED"
  | "ASSETS_UNAVAILABLE"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE";

/** SGP Challenges 的玩家资产摘要；null 表示服务没有返回该分类，绝不补成当前账号数据。 */
export interface PlayerAssetSummary {
  puuid: string;
  champions: number | null;
  championSkins: number | null;
  chromaSkins: number | null;
  wardSkins: number | null;
  summonerIcons: number | null;
  emotes: number | null;
}

/** 玩家藏品摘要查询结果包装 */
export interface PlayerAssetSummaryResult {
  assets: PlayerAssetSummary;
  status: Exclude<PlayerAssetsStatus, "idle" | "loading">;
  errorCode?: PlayerAssetsErrorCode;
  sgpServerId: string;
  fetchedAt?: string;
}

/** 英雄成就总览 */
export interface ChampionMasterySummary {
  score?: number;
  topChampions: ChampionMasteryEntry[];
}

/** 单个英雄成就条目 */
export interface ChampionMasteryEntry {
  championId: number;
  championLevel: number;
  championPoints: number;
  championPointsSinceLastLevel?: number;
  championPointsUntilNextLevel?: number;
  championSeasonMilestone?: number;
  highestGrade?: string;
  milestoneGrades?: string[] | null;
  lastPlayTime?: number | string;
  tokensEarned?: number;
}

/** 本机英雄联盟完整首页快照 */
export interface LeagueSnapshot {
  phase:
    | "ready"
    | "lobby"
    | "matchmaking"
    | "ready-check"
    | "champ-select"
    | "game-start"
    | "in-game"
    | "end-of-game";
  account: CollectedAccount["account"];
  ranked: CollectedAccount["ranked"];
  matches: RecentMatch[];
  friends: LeagueFriend[];
  champions?: ChampionMetadata[];
  items?: GameDataMetadata[];
  perks?: GameDataMetadata[];
  spells?: GameDataMetadata[];
  augments?: GameDataMetadata[];
  assets?: AccountAssets;
  championMastery?: ChampionMasterySummary;
  collectedAt: string;
}

/** 静态游戏数据集合名称 */
export type GameDataCollection =
  | "champions"
  | "items"
  | "perks"
  | "perkStyles"
  | "summonerSpells"
  | "augments"
  | "queues"
  | "maps"
  | "gameModeMutators";

/** 单条静态游戏数据的来源溯源元信息 */
export interface GameDataEntryProvenance {
  source: "lcu" | "cache" | "builtin" | "cdragon" | "supplied";
  version?: string;
  locale?: string;
}

/** 附带溯源信息的合并静态游戏数据条目 */
export interface MergedGameDataEntry<T> extends GameDataEntryProvenance {
  value: T;
}

/** 按数字 ID 索引的合并静态游戏数据集合 */
export type MergedGameDataCollection<T> = Record<number, MergedGameDataEntry<T>>;

/** 静态游戏数据注册表 */
export interface GameDataRegistry {
  /** 按 mapId_gameMode 索引的官方模式选择悬浮图标资源。 */
  mapAssets?: Record<string, string>;
  version?: string;
  locale?: string;
  collectionLocales?: Partial<Record<GameDataCollection, string>>;
  entryMetadata?: Partial<Record<GameDataCollection, Record<number, GameDataEntryProvenance>>>;
  /** 实际资源版本号；严禁将 latest 持久化为 LCU 版本。 */
  collectionVersions?: Partial<Record<GameDataCollection, string>>;
  champions: ChampionMetadata[];
  items: GameDataMetadata[];
  perks: PerkMetadata[];
  perkStyles: GameDataMetadata[];
  summonerSpells: GameDataMetadata[];
  augments: GameDataMetadata[];
  queues: GameDataMetadata[];
  maps: GameDataMetadata[];
  gameModeMutators: GameDataMetadata[];
}
