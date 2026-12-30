import type { GameDataRefVM } from "../../game-data/display/gameDataDisplay.types";
import type {
  CurrentGamePlayer,
  CurrentGameSnapshot,
  CurrentGameTeam,
  RecentMatch,
} from "@leaguerift/game-bridge";
import type { OngoingMetricKey } from "../OngoingReadOnlyModel";
import type { LanePosition } from "../resolveCurrentPosition";
import type { PlayerHeaderCompactVM } from "../playerHeaderCompactVm";
import type { PlayerCardTagSettings, PlayerCardTagVM } from "../playerCardTags";
import type { ChampionUsageMode, PlayerChampionUsageVM } from "../playerChampionUsage";
import type { OngoingPlayerMatchHistoryVM } from "../matchHistorySummaryVm";

export type { LanePosition };

/** 玩家综合评分色调档位 */
export type ScoreTone = "unknown" | "cold" | "steady" | "good" | "hot";

/** 单双/灵活排位段位展示视图 */
export interface RankVM {
  queueType: string;
  tier: string;
  division: string;
  leaguePoints: number;
  wins?: number;
  losses?: number;
  winRate?: number;
  label: string;
  text: string;
}

/** 英雄或分路图标展示项 */
export interface IconVM {
  id: number | string;
  name: string;
  url: string;
  fallbackUrl?: string;
}

/** 玩家标签语义分类 */
export type PlayerTagType =
  | "self"
  | "premade"
  | "opponent"
  | "winrate"
  | "lane"
  | "hero"
  | "warning"
  | "success"
  | "info";

/** 单条玩家特征或状态标签 */
export interface PlayerTagVM {
  id: string;
  label: string;
  type: PlayerTagType;
  level?: "normal" | "success" | "warning" | "danger";
  title?: string;
  priority: number;
}

/** 打野路线偏好入口触发状态 */
export interface JunglePreferenceTriggerVM {
  enabled: boolean;
  loading: boolean;
  briefText: string;
  sampleCount?: number;
  preferenceText?: string;
}

/** 当前队列近期胜率汇总视图 */
export interface CurrentQueueWinRateVM {
  wins: number;
  losses: number;
  total: number;
  winRate: number;
  text: string;
}

/** 实时对局单名玩家卡片完整视图模型 */
export interface CurrentGamePlayerCardVM {
  puuid: string;
  platformId?: string;
  region?: string;
  participantId?: number;
  premadeGroupId?: string;
  draftFloorText?: string;
  header: PlayerHeaderCompactVM;
  gameName: string;
  tagLine?: string;
  profileIconId?: number;
  displayName: string;
  teamId: 100 | 200;
  side: "blue" | "red";
  position: LanePosition;
  positionText: string;
  positionShort: string;
  positionIconUrl: string;
  championId: number;
  championName: string;
  championIconUrl: string;
  avatarIconUrl: string;
  level?: number;
  levelText: string;
  soloRank: RankVM | null;
  flexRank: RankVM | null;
  currentQueueWinRate: CurrentQueueWinRateVM | null;
  cardMetrics: Record<OngoingMetricKey, string>;
  kda: number | null;
  kdaText: string;
  score: number;
  scoreText: string;
  scoreTone: ScoreTone;
  spells: GameDataRefVM[];
  perks: GameDataRefVM[];
  augments?: GameDataRefVM[];
  recentChampions: IconVM[];
  importantChampions: IconVM[];
  recentLaneIcons: IconVM[];
  matchHistory: OngoingPlayerMatchHistoryVM;
  jungleSourceMatches: RecentMatch[];
  tags: PlayerTagVM[];
  cardTags: PlayerCardTagVM[];
  championUsage: PlayerChampionUsageVM[];
  isCurrentUser: boolean;
  isFriend: boolean;
  isJungle: boolean;
  junglePreference: JunglePreferenceTriggerVM | null;
}

/** 实时对局整支队伍展示视图模型 */
export interface CurrentGameTeamVM {
  id: string;
  side: "blue" | "red";
  teamId: 100 | 200;
  title: string;
  loadedCount: number;
  players: CurrentGamePlayerCardVM[];
  tags: PlayerTagVM[];
  summary: {
    winRate?: number;
    kda?: number;
    score?: number;
    corePlayerName?: string;
    premadeLabels: string[];
  };
}

/** 按玩家 PUUID 缓存已构造卡片视图模型的缓存表 */
export type PlayerCardBuildCache = Map<string, {
  source: CurrentGamePlayer;
  teamId: string;
  teamIndex: number;
  playerIndex: number;
  phase: CurrentGameSnapshot["phase"];
  mapId?: number;
  gameMode?: string;
  championNames?: ReadonlyMap<number, string>;
  playerCardTagSettings: PlayerCardTagSettings;
  championUsageMode: ChampionUsageMode;
  showMatchHistoryItemBorder: boolean;
  matchHistoryVisibleCount: number;
  matchHistoryLoading: boolean;
  teamDamageTotal: number;
  teamGoldTotal: number;
  vm: CurrentGamePlayerCardVM;
}>;

/** 构造单名玩家实时对局卡片视图模型的参数对象 */
export interface BuildCurrentGamePlayerCardVMInput {
  cache?: PlayerCardBuildCache;
  player: CurrentGamePlayer;
  team: CurrentGameTeam;
  teamIndex: number;
  playerIndex: number;
  snapshot: CurrentGameSnapshot;
  championNames?: ReadonlyMap<number, string>;
  playerCardTagSettings?: PlayerCardTagSettings;
  championUsageMode?: ChampionUsageMode;
  showMatchHistoryItemBorder?: boolean;
  matchHistoryVisibleCount?: number;
  matchHistoryLoading?: boolean;
  teamDamageTotal?: number;
  teamGoldTotal?: number;
}
