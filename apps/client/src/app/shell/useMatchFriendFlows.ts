import { useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type {
  CurrentGameSnapshot,
  FriendRankingEntry,
  FriendRankings,
  LeagueSnapshot,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  getFriendMatchHistory,
  getFriendRankings,
  searchPlayerProfile,
} from "../../bridge";
import { loadCareerProfile } from "../../features/matches/careerPrivacyState";
import { matchHistoryMaxLoadCount } from "../../features/matches/matchHistoryLoadPolicy";
import type { PlayerHistoryOpenContext } from "../../features/matches/playerHistoryOpenContext";
import {
  friendHistoryCacheKey,
  friendHistoryFreshMs,
  isFreshCache,
  loadFriendMatchHistoryCache,
  mergeMatches,
  saveFriendMatchHistoryCache,
} from "../../match-cache";
import { ongoingRecentMatchesForPuuid } from "../appRuntime";

// 好友排行、好友/对局玩家战绩加载与跨区搜索流程 Hook。
export function useFriendMatchFlows({
  league,
  ongoingSnapshot,
  selectedFriend,
  friendMatches,
  friendMatchesLoading,
  friendMatchesHasMore,
  friendHistoryRequestId,
  openPlayerHistoryContext,
  closeMatchDetail,
  resetEncounter,
  setFriendRankings,
  setFriendRankingsLoading,
  setFriendRankingsError,
  setSelectedFriend,
  setFriendMatches,
  setFriendMatchesLoading,
  setFriendMatchesError,
  setFriendMatchesHasMore,
  setToast,
}: {
  league?: LeagueSnapshot;
  ongoingSnapshot?: CurrentGameSnapshot;
  selectedFriend?: FriendRankingEntry;
  friendMatches: RecentMatch[];
  friendMatchesLoading: boolean;
  friendMatchesHasMore: boolean;
  friendHistoryRequestId: MutableRefObject<number>;
  openPlayerHistoryContext: (playerId: string, context?: PlayerHistoryOpenContext) => void;
  closeMatchDetail: () => void;
  resetEncounter: () => void;
  setFriendRankings: Dispatch<SetStateAction<FriendRankings | undefined>>;
  setFriendRankingsLoading: Dispatch<SetStateAction<boolean>>;
  setFriendRankingsError: Dispatch<SetStateAction<string>>;
  setSelectedFriend: Dispatch<SetStateAction<FriendRankingEntry | undefined>>;
  setFriendMatches: Dispatch<SetStateAction<RecentMatch[]>>;
  setFriendMatchesLoading: Dispatch<SetStateAction<boolean>>;
  setFriendMatchesError: Dispatch<SetStateAction<string>>;
  setFriendMatchesHasMore: Dispatch<SetStateAction<boolean>>;
  setToast: (message: string) => void;
}) {
  const friendRankingsRef = useRef<FriendRankings | undefined>(undefined);
  const friendRankingsRequestInFlight = useRef(false);

  async function refreshFriendRankings(force = false) {
    if (friendRankingsRequestInFlight.current) return;
    const cached = friendRankingsRef.current;
    const cacheAge = cached ? Date.now() - new Date(cached.updatedAt).getTime() : Number.POSITIVE_INFINITY;
    if (!force && cacheAge < 55_000) return;
    friendRankingsRequestInFlight.current = true;
    setFriendRankingsLoading(true);
    try {
      const next = await getFriendRankings();
      friendRankingsRef.current = next;
      setFriendRankings(next);
      setFriendRankingsError("");
    } catch (error) {
      setFriendRankingsError(error instanceof Error ? error.message : String(error));
    } finally {
      friendRankingsRequestInFlight.current = false;
      setFriendRankingsLoading(false);
    }
  }

  async function selectFriend(
    friend: FriendRankingEntry,
    options: { initialMatches?: RecentMatch[]; historyContext?: PlayerHistoryOpenContext } = {},
  ) {
    const requestId = friendHistoryRequestId.current + 1;
    friendHistoryRequestId.current = requestId;
    openPlayerHistoryContext(friend.id, options.historyContext);
    const cacheKey = friendHistoryCacheKey(friend);
    const cached = loadFriendMatchHistoryCache(cacheKey);
    const initialMatches = options.initialMatches ?? [];
    const visibleMatches = initialMatches.length
      ? mergeMatches(initialMatches, cached?.matches ?? [])
      : cached?.matches ?? [];
    const cacheIsFresh = isFreshCache(cached, friendHistoryFreshMs);
    closeMatchDetail();
    resetEncounter();
    setSelectedFriend(friend);
    setFriendMatches(visibleMatches);
    setFriendMatchesError("");
    setFriendMatchesHasMore(cached?.hasMore ?? initialMatches.length >= 20);
    setFriendMatchesLoading(!cacheIsFresh);
    if (cacheIsFresh) return;
    if (friend.matchHistoryAvailable === false) {
      setFriendMatchesLoading(false);
      setFriendMatchesHasMore(false);
      return;
    }
    try {
      const result = await getFriendMatchHistory(friend.id, 0, 20, friend.platformId, undefined, "high");
      if (friendHistoryRequestId.current !== requestId) return;
      setFriendMatches(result.matches);
      setFriendMatchesHasMore(result.hasMore);
      saveFriendMatchHistoryCache(cacheKey, result.matches, result.hasMore);
    } catch (error) {
      if (friendHistoryRequestId.current !== requestId) return;
      if (!cached?.matches.length) {
        setFriendMatchesError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (friendHistoryRequestId.current === requestId) setFriendMatchesLoading(false);
    }
  }

  function selectMatchPlayer(player: MatchRosterPlayer, context?: PlayerHistoryOpenContext) {
    if (!player.puuid) {
      setToast("该场对局没有返回玩家标识，暂时无法打开战绩");
      return;
    }
    const fallback: FriendRankingEntry = {
      id: player.puuid,
      gameName: player.gameName,
      tagLine: player.tagLine,
      profileIconId: player.profileIconId,
      region: player.region,
      platformId: player.platformId,
      availability: "",
      gameStatus: "对局玩家",
      isCurrentUser: player.puuid === league?.account.puuid,
      privacy: "UNKNOWN",
      privacySource: null,
      ranked: [],
    };
    const initialMatches = ongoingRecentMatchesForPuuid(ongoingSnapshot, player.puuid);
    // 直接使用当前对局快照中已有的数据打开详情页。
    // 资料补全刻意与首屏渲染解耦：
    // get_player_profile 还会拉取段位、资产与英雄成就，绝不能
    // 阻塞玩家近期战绩列表的展示。
    void selectFriend(fallback, { initialMatches, historyContext: context });
    void loadCareerProfile(fallback)
      .then(({ profile }) => {
        setSelectedFriend((current) => {
          if (!current || current.id !== player.puuid) return current;
          return {
            ...current,
            ...profile,
            platformId: current.platformId ?? profile.platformId,
            region: current.region ?? profile.region,
          };
        });
      })
      .catch(() => {
        // 当 LCU 资料补全失败时，轻量资料仍可正常使用。
      });
  }

  async function searchAndSelectPlayer(query: string, region?: string) {
    return searchPlayerProfile(query, region);
  }

  async function loadMoreFriendMatches() {
    if (!selectedFriend || friendMatchesLoading || !friendMatchesHasMore) return;
    const requestId = friendHistoryRequestId.current + 1;
    friendHistoryRequestId.current = requestId;
    const cacheKey = friendHistoryCacheKey(selectedFriend);
    setFriendMatchesLoading(true);
    try {
      const result = await getFriendMatchHistory(
        selectedFriend.id,
        friendMatches.length,
        20,
        selectedFriend.platformId,
      );
      if (friendHistoryRequestId.current !== requestId) return;
      const ids = new Set(friendMatches.map((match) => match.gameId));
      const merged = [...friendMatches, ...result.matches.filter((match) => !ids.has(match.gameId))]
        .slice(0, matchHistoryMaxLoadCount);
      setFriendMatches(merged);
      setFriendMatchesHasMore(result.hasMore);
      saveFriendMatchHistoryCache(cacheKey, merged, result.hasMore);
    } catch (error) {
      if (friendHistoryRequestId.current === requestId) {
        setFriendMatchesError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (friendHistoryRequestId.current === requestId) setFriendMatchesLoading(false);
    }
  }

  return {
    refreshFriendRankings,
    selectFriend,
    selectMatchPlayer,
    searchAndSelectPlayer,
    loadMoreFriendMatches,
  };
}
