/** 本机英雄联盟客户端运行阶段 */
export type ClientPhase =
  | "unavailable"
  | "offline"
  | "launching"
  | "authenticating"
  | "ready"
  | "lobby"
  | "matchmaking"
  | "ready-check"
  | "champ-select"
  | "game-start"
  | "in-game"
  | "pre-end-of-game"
  | "end-of-game";

/** 本地桥接层当前平台可用能力描述 */
export interface BridgeCapabilities {
  platform: "web" | "windows";
  canLaunchTcls: boolean;
  canLaunchWeGame: boolean;
  canLaunchRiotClient: boolean;
  canReadLeagueClient: boolean;
  canCollectSnapshots: boolean;
}

/** 已安装的官方启动器类型 */
export type ClientInstallationKind = "tcls" | "wegame" | "riot";

/** 生涯隐私公开状态 */
export type CareerPrivacy = "PUBLIC" | "PRIVATE" | "UNKNOWN";

/** 生涯隐私状态的数据来源 */
export type CareerPrivacySource = "lcu" | "sgp" | null;

/** 前端用于展示生涯隐私加载与结果的聚合状态 */
export interface CareerPrivacyState {
  status: CareerPrivacy;
  loading: boolean;
  source: CareerPrivacySource;
  error: string | null;
  fetchedAt: number | null;
}

/** 将 LCU / SGP 返回的原始隐私字段标准化为统一枚举 */
export function normalizeCareerPrivacy(value: unknown): CareerPrivacy {
  if (typeof value !== "string") return "UNKNOWN";
  const normalized = value.trim().toUpperCase();
  if (normalized === "PUBLIC") return "PUBLIC";
  if (normalized === "PRIVATE") return "PRIVATE";
  return "UNKNOWN";
}

/** 探测到的本机启动器安装信息 */
export interface ClientInstallation {
  kind: ClientInstallationKind;
  name: string;
  path?: string;
  available: boolean;
}

/** 本地桥接层与英雄联盟客户端的连接状态 */
export type ClientConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "multiple-clients";

/** 可供用户选择接入的运行中英雄联盟客户端实例 */
export interface ConnectableLeagueClient {
  pid: number;
  region?: string;
  rsoPlatformId?: string;
  gameName?: string;
  tagLine?: string;
  profileIconId?: number;
  summonerLevel?: number;
  detectedAt: string;
}

/** 本机游戏客户端总体状态快照 */
export interface GameClientState {
  phase: ClientPhase;
  connectionStatus?: ClientConnectionStatus;
  region?: string;
  accountName?: string;
  autoConnect?: boolean;
  pollIntervalMs?: number;
  activeClientPid?: number;
  installations?: ClientInstallation[];
  connectableClients?: ConnectableLeagueClient[];
  updatedAt: string;
}

/** 官方登录请求状态对象 */
export interface LoginRequest {
  id: string;
  state: "waiting" | "approved" | "expired" | "cancelled";
  expiresAt: string;
}

/** 从本机英雄联盟客户端采集的脱敏账号与排位快照 */
export interface CollectedAccount {
  account: {
    puuid: string;
    region: string;
    sgpServerId?: string;
    gameName: string;
    tagLine?: string;
    profileIconId?: number;
    summonerLevel?: number;
  };
  ranked: Array<{
    queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";
    tier: string;
    division: string;
    leaguePoints: number;
    wins: number;
    losses: number;
    source?: "lcu" | "sgp";
    previousSeasonEndTier?: string | null;
    previousSeasonEndDivision?: string | null;
    previousSeasonEndLeaguePoints?: number | null;
    previousSeasonHighestTier?: string | null;
    previousSeasonHighestDivision?: string | null;
    previousSeasonHighestLeaguePoints?: number | null;
    highestTier?: string | null;
    highestDivision?: string | null;
    highestLeaguePoints?: number | null;
  }>;
  collectedAt: string;
  source: "league-client";
  collectorVersion: string;
}
