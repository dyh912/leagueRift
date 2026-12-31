import type {
  BridgeCapabilities,
  CollectedAccount,
  GameClientState,
  LoginRequest,
} from "./client-state";
import type {
  MatchCoreDetail,
  MatchDetailRequest,
  MatchHistoryPage,
  MatchRosterPlayer,
  MatchTimelineDetail,
} from "./matches";
import type {
  CurrentGamePlayerStats,
  CurrentGameSnapshot,
  PlayerSummaryResult,
  RemoteLiveGameSnapshot,
  SpectateLaunchResult,
} from "./live-game";
import type {
  ChampionMasteryEntry,
  FriendRankingEntry,
  FriendRankings,
  GameDataRegistry,
  HeroRankingDiagnostics,
  HeroRankingResult,
  LeagueSnapshot,
  PlayerAssetSummaryResult,
  WeGameSessionStatus,
} from "./player-and-gamedata";

/** 取消事件订阅的清理函数 */
export type Unsubscribe = () => void;

/** 跨 Web 与 Windows 桌面端统一的本机游戏桥接能力接口 */
export interface GameBridge {
  capabilities(): Promise<BridgeCapabilities>;
  getClientState(): Promise<GameClientState>;
  launchTcls(): Promise<void>;
  launchWeGame(): Promise<void>;
  launchRiotClient(): Promise<void>;
  connectLeagueClient(pid: number): Promise<void>;
  requestOfficialLogin(): Promise<LoginRequest>;
  subscribeClientState(
    listener: (state: GameClientState) => void,
  ): Unsubscribe;
  collectCurrentAccount(): Promise<CollectedAccount>;
  getLeagueSnapshot(): Promise<LeagueSnapshot>;
  getMatchHistoryPage(begIndex: number, pageSize: number): Promise<MatchHistoryPage>;
  getFriendMatchHistory(
    puuid: string,
    begIndex: number,
    pageSize: number,
    platformId?: string,
  ): Promise<MatchHistoryPage>;
  getCurrentGameSnapshot(matchCount?: number, detailCount?: number): Promise<CurrentGameSnapshot>;
  getCurrentGameIdentitySnapshot(): Promise<CurrentGameSnapshot>;
  getCurrentGamePlayerSummary(
    puuid: string,
    matchCount?: number,
    detailCount?: number,
    platformId?: string,
    queueTag?: string,
  ): Promise<CurrentGamePlayerStats>;
  getCurrentGamePlayerSummaries(
    puuids: string[],
    fastMatchCount?: number,
    platformId?: string,
    queueTag?: string,
  ): Promise<PlayerSummaryResult[]>;
  getRemoteLiveGame(puuid: string, platformId?: string, forceRefresh?: boolean): Promise<RemoteLiveGameSnapshot>;
  launchRemoteSpectate(puuid: string, platformId?: string): Promise<SpectateLaunchResult>;
  getGameDataRegistry(): Promise<GameDataRegistry>;
  getMatchDetail(request: MatchDetailRequest): Promise<MatchCoreDetail>;
  getMatchTimeline(request: MatchDetailRequest): Promise<MatchTimelineDetail>;
  getFriendRankings(): Promise<FriendRankings>;
  getPlayerProfile(
    player: Pick<MatchRosterPlayer, "puuid" | "gameName" | "tagLine" | "profileIconId" | "platformId" | "region">,
  ): Promise<FriendRankingEntry>;
  getPlayerAssetSummary(
    puuid: string,
    sgpServerId: string,
    forceRefresh?: boolean,
  ): Promise<PlayerAssetSummaryResult>;
  getPlayerChampionMastery(puuid: string): Promise<ChampionMasteryEntry[]>;
  getWeGameSessionStatus(): Promise<WeGameSessionStatus>;
  getHeroRankingDiagnostics(): Promise<HeroRankingDiagnostics>;
  getHeroRanking(input: {
    gameName: string;
    tagLine?: string;
    championId: number;
    region?: string;
    platformId?: string;
  }): Promise<HeroRankingResult>;
  searchPlayerProfile(query: string, region?: string): Promise<FriendRankingEntry>;
}

/** 浏览器 Web 环境下的只读降级游戏桥接实现 */
export const webGameBridge: GameBridge = {
  async capabilities() {
    return {
      platform: "web",
      canLaunchTcls: false,
      canLaunchWeGame: false,
      canLaunchRiotClient: false,
      canReadLeagueClient: false,
      canCollectSnapshots: false,
    };
  },
  async getClientState() {
    return {
      phase: "unavailable",
      connectionStatus: "disconnected",
      autoConnect: false,
      pollIntervalMs: 2_000,
      installations: [],
      connectableClients: [],
      updatedAt: new Date().toISOString(),
    };
  },
  async launchTcls() {
    throw new Error("TCLS launch is only available in the Windows app.");
  },
  async launchWeGame() {
    throw new Error("WeGame launch is only available in the Windows app.");
  },
  async launchRiotClient() {
    throw new Error("Riot Client launch is only available in the Windows app.");
  },
  async connectLeagueClient() {
    throw new Error("League Client connection is only available in the Windows app.");
  },
  async requestOfficialLogin() {
    throw new Error("Official login requests require the Windows app.");
  },
  subscribeClientState() {
    return () => undefined;
  },
  async collectCurrentAccount() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getLeagueSnapshot() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getMatchHistoryPage() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getFriendMatchHistory() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getCurrentGameSnapshot(_matchCount?: number, _detailCount?: number) {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getCurrentGameIdentitySnapshot() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getCurrentGamePlayerSummary() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getCurrentGamePlayerSummaries() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getRemoteLiveGame(puuid: string, platformId?: string, _forceRefresh?: boolean) {
    return {
      puuid,
      platformId: platformId ?? "",
      state: "unavailable",
      spectate: { available: false },
      errorCode: "web-local-only",
      checkedAt: new Date().toISOString(),
    } satisfies RemoteLiveGameSnapshot;
  },
  async launchRemoteSpectate() {
    return {
      success: false,
      status: "client-unavailable",
      message: "观战需要使用 Windows 桌面端",
    } satisfies SpectateLaunchResult;
  },
  async getMatchDetail(_request: MatchDetailRequest) {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getGameDataRegistry() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getMatchTimeline(_request: MatchDetailRequest) {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getFriendRankings() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getPlayerProfile() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getPlayerAssetSummary() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getPlayerChampionMastery() {
    throw new Error("League Client collection requires the Windows app.");
  },
  async getWeGameSessionStatus() {
    return { available: false, brokerReady: false };
  },
  async getHeroRankingDiagnostics() {
    return { cachedPages: 0, negativeEntries: 0 };
  },
  async getHeroRanking(input) {
    return {
      status: "unavailable",
      source: "wegame",
      championId: input.championId,
      placements: [],
      reason: "session-required",
    } satisfies HeroRankingResult;
  },
  async searchPlayerProfile() {
    throw new Error("League Client collection requires the Windows app.");
  },
};
