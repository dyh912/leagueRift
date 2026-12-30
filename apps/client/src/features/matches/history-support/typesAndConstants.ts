import type { OngoingAnalysisDraft } from "../../ongoing/analysisDraft";
import type {
  EncounterPage,
  FriendRankingEntry,
  FriendRankings,
  LeagueSnapshot,
  MatchCoreDetail,
  MatchDetail,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import type { RecentMatchCacheInfo } from "../../../app/appRuntime";
import type { JungleAnalysisByPuuid } from "../jungleAnalysisService";
import type { MatchHistoryLoadOptions } from "../matchHistoryLoadPolicy";
import type { PlayerHistoryOpenContext, PlayerHistoryOpener } from "../playerHistoryOpenContext";

// 战绩页分栏、筛选模式、快速切换召唤师与页面属性定义。
export type MatchSection = "overview" | "friends" | "search";
export type MatchQueueFilter =
  | "all"
  | "category:ranked"
  | "category:normal"
  | `queue:${number}`;
type LegacyMatchMode =
  | "solo"
  | "flex"
  | "ranked"
  | "normal"
  | "aram"
  | "hextech-aram"
  | "arena"
  | "urf"
  | "one-for-all"
  | "ultimate-spellbook"
  | "nexus-blitz"
  | "swarm"
  | "bot"
  | "custom"
  | "practice"
  | "other";
export type MatchMode = MatchQueueFilter | LegacyMatchMode;

export type QuickSummoner = {
  id: string;
  gameName: string;
  tagLine?: string;
  profileIconId?: number;
  region?: string;
  platformId?: string;
  label: string;
  kind: "current" | "friend" | "player";
  availability?: string;
  gameStatus?: string;
  friend?: FriendRankingEntry;
  player?: MatchRosterPlayer;
};

export type JungleRequest = import("../jungleAnalysisRuntime").JungleRequest;

export type MatchHistoryPageProps = {
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  pageSize: number;
  hasMore: boolean;
  loading: boolean;
  error?: string;
  matchCacheInfo?: RecentMatchCacheInfo;
  onRequestCount: (count: number, options?: MatchHistoryLoadOptions) => Promise<number>;
  onPageSizeChange: (size: number) => void;
  onOpen: (gameId: string) => void;
  onRetry: () => void;
  selectedGameId?: string;
  detail?: MatchCoreDetail | MatchDetail;
  detailLoading: boolean;
  detailError?: string;
  onCloseDetail: () => void;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleDetails?: (request?: JungleRequest) => void;
  friendRankings?: FriendRankings;
  friendRankingsLoading: boolean;
  friendRankingsError?: string;
  onRefreshFriendRankings: () => void;
  selectedFriend?: FriendRankingEntry;
  playerHistoryOpenContext?: PlayerHistoryOpenContext;
  friendMatches: RecentMatch[];
  friendMatchesLoading: boolean;
  friendMatchesError?: string;
  friendMatchesHasMore: boolean;
  onRequestFriendJungleDetails?: (request?: JungleRequest) => void;
  onSelectFriend: (friend: FriendRankingEntry) => void;
  onCloseFriend: () => void;
  onLoadMoreFriendMatches: () => void;
  encounterPage?: EncounterPage;
  encounterLoading?: boolean;
  encounterError?: string;
  onEncounterPageChange?: (page: number) => void;
  onOpenPlayer: PlayerHistoryOpener;
  onSearchPlayer: (query: string, region?: string) => Promise<FriendRankingEntry>;
  league?: LeagueSnapshot;
};

export const legacyRecentSummonersStorageKey = "leaguerift:match-recent-summoners:v1";
export const recentSummonersStorageKey = "leaguerift:match-recent-summoners:v2";

export const searchRegions = [
  "艾欧尼亚（当前）",
  "黑色玫瑰",
  "联盟一区",
  "联盟二区",
  "联盟三区",
  "联盟四区",
  "联盟五区",
  "峡谷之巅",
  "体验服",
];

export const regionReference = [
  ["联盟一区", ["均衡教派", "巨神峰", "教育网", "男爵领域", "皮尔特沃夫", "守望之海", "影流", "祖安"]],
  ["联盟二区", ["暗影岛", "卡拉曼达", "雷瑟守备", "诺克萨斯", "征服之海", "战争学院"]],
  ["联盟三区", ["班德尔城", "裁决之地", "钢铁烈阳", "皮城警备", "水晶之痕"]],
  ["联盟四区", ["比尔吉沃特", "弗雷尔卓德", "扭曲丛林"]],
  ["联盟五区", ["德玛西亚", "巨龙之巢", "恕瑞玛", "无畏先锋"]],
] as const;

export const summaryPreviewCountOptions = [6, 8, 10, 12];

export const matchModeOptions: Array<{ value: MatchMode; label: string; shortLabel?: string }> = [
  { value: "all", label: "所有模式" },
  { value: "solo", label: "排位赛 单排/双排", shortLabel: "单双排" },
  { value: "flex", label: "排位赛 灵活组排", shortLabel: "灵活组排" },
  { value: "ranked", label: "排位赛 全部", shortLabel: "排位赛" },
  { value: "normal", label: "匹配模式" },
  { value: "aram", label: "极地大乱斗" },
  { value: "hextech-aram", label: "海克斯大乱斗" },
  { value: "arena", label: "斗魂竞技场" },
  { value: "urf", label: "无限火力" },
  { value: "one-for-all", label: "克隆大作战" },
  { value: "ultimate-spellbook", label: "终极魔典" },
  { value: "nexus-blitz", label: "极限闪击" },
  { value: "swarm", label: "无尽狂潮" },
  { value: "bot", label: "人机模式" },
  { value: "custom", label: "自定义模式" },
  { value: "practice", label: "训练模式" },
  { value: "other", label: "其他模式" },
];

export function queueFilterValue(queueId: number): MatchQueueFilter {
  return `queue:${queueId}`;
}

export function clearStoredRecentSummoners() {
  try {
    window.localStorage.removeItem(recentSummonersStorageKey);
    window.localStorage.removeItem(legacyRecentSummonersStorageKey);
  } catch {
    // 浏览器在隐私模式或受限环境下可能会拦截本地存储访问。
  }
}
