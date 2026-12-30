import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type {
  CurrentGameSnapshot,
  FriendRankings,
  GameClientState,
  LeagueSnapshot,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { getFriendMatchHistory, getLeagueSnapshot, setDesktopCloseStrategy } from "../../bridge";
import { matchHistoryMaxLoadCount, type MatchHistoryLoadOptions } from "../../features/matches/matchHistoryLoadPolicy";
import { ongoingRefreshIntervalMs, type OngoingGamePrefetchService } from "../../features/ongoing/OngoingGamePrefetchService";
import { mockOngoingMatches, mockOngoingSnapshot } from "../../features/ongoing/ongoingMockData";
import type { useAppSettings } from "../../features/settings/settings.store";
import { startUpdateAwareInterval } from "../../features/update/updateBackgroundTasks";
import {
  friendHistoryCacheKey,
  friendHistoryFreshMs,
  isFreshCache,
  loadFriendMatchHistoryCache,
  saveFriendMatchHistoryCache,
} from "../../match-cache";
import { scheduleTrackedIdleTask } from "../../performance/DesktopPerformanceMonitor";
import {
  isLeagueUnavailableError,
  pageRequiresLeague,
} from "../appRuntime";
import type { AppPage } from "../navigation";
import { useGlobalRuntimeEvents } from "../runtime/useGlobalRuntimeEvents";
import { friendPreloadRank, ongoingMockMode } from "./appShellConstants";

// 应用主壳层生命周期同步、轮询、预加载与实时对局刷新编排 Hook。
export function useAppRuntimeEffects({
  desktop,
  client,
  clientConnected,
  league,
  leagueDisconnected,
  leagueError,
  currentPlayerTabReady,
  page,
  settings,
  historyLength,
  historyHasMore,
  historyLoading,
  friendRankings,
  ongoingSnapshot,
  clientConnectedRef,
  ongoingPrefetchService,
  clearLeagueRuntimeState,
  refreshLeague,
  applyLeagueSnapshot,
  loadHistoryTo,
  refreshFriendRankings,
  setPage,
  setClient,
  setLeagueDisconnected,
  setLeagueError,
  setHistory,
  setOngoingSnapshot,
  setOngoingLoading,
  setOngoingError,
  setToast,
}: {
  desktop: boolean;
  client: GameClientState;
  clientConnected: boolean;
  league?: LeagueSnapshot;
  leagueDisconnected: boolean;
  leagueError: string;
  currentPlayerTabReady: boolean;
  page: AppPage;
  settings: ReturnType<typeof useAppSettings>;
  historyLength: number;
  historyHasMore: boolean;
  historyLoading: boolean;
  friendRankings?: FriendRankings;
  ongoingSnapshot?: CurrentGameSnapshot;
  clientConnectedRef: MutableRefObject<boolean>;
  ongoingPrefetchService: MutableRefObject<OngoingGamePrefetchService>;
  clearLeagueRuntimeState: (reason?: string, options?: { clearPersistentDetails?: boolean }) => void;
  refreshLeague: () => Promise<void>;
  applyLeagueSnapshot: (snapshot: LeagueSnapshot) => void;
  loadHistoryTo: (requestedCount: number, options?: MatchHistoryLoadOptions) => Promise<number>;
  refreshFriendRankings: (force?: boolean) => Promise<void>;
  setPage: Dispatch<SetStateAction<AppPage>>;
  setClient: Dispatch<SetStateAction<GameClientState>>;
  setLeagueDisconnected: Dispatch<SetStateAction<boolean>>;
  setLeagueError: Dispatch<SetStateAction<string>>;
  setHistory: Dispatch<SetStateAction<RecentMatch[]>>;
  setOngoingSnapshot: Dispatch<SetStateAction<CurrentGameSnapshot | undefined>>;
  setOngoingLoading: Dispatch<SetStateAction<boolean>>;
  setOngoingError: Dispatch<SetStateAction<string>>;
  setToast: (message: string) => void;
}) {
  const friendPreloadKeys = useRef(new Set<string>());
  const ongoingRefreshInFlight = useRef<Promise<void> | undefined>(undefined);
  const leaguePhaseRef = useRef<string | undefined>(undefined);

  async function refreshOngoingGame(showLoading = true) {
    if (ongoingRefreshInFlight.current) return ongoingRefreshInFlight.current;
    const request = (async () => {
      if (ongoingMockMode) {
        setOngoingSnapshot(mockOngoingSnapshot);
        setHistory(mockOngoingMatches);
        setOngoingError("");
        setToast("已刷新 mock 对局数据");
        return;
      }
      if (showLoading && !ongoingSnapshot) setOngoingLoading(true);
      try {
        await ongoingPrefetchService.current.refreshLive({
          settings: settings.ongoing,
          onSnapshot: setOngoingSnapshot,
        });
        setOngoingError("");
      } catch (error) {
        if (isLeagueUnavailableError(error)) {
          clearLeagueRuntimeState("英雄联盟客户端已关闭或 LCU 已断开", { clearPersistentDetails: true });
          return;
        }
        setOngoingError(error instanceof Error ? error.message : String(error));
      } finally {
        if (showLoading) setOngoingLoading(false);
      }
    })();
    const tracked = request.finally(() => {
      if (ongoingRefreshInFlight.current === tracked) ongoingRefreshInFlight.current = undefined;
    });
    ongoingRefreshInFlight.current = tracked;
    return tracked;
  }

  useEffect(() => {
    if (ongoingMockMode || !desktop || leagueDisconnected || !clientConnected) return;
    const refresh = async () => {
      try {
        const snapshot = await getLeagueSnapshot();
        applyLeagueSnapshot(snapshot);
      } catch (error) {
        if (isLeagueUnavailableError(error)) {
          clearLeagueRuntimeState("英雄联盟客户端已关闭或 LCU 已断开", { clearPersistentDetails: true });
          return;
        }
        setLeagueError(error instanceof Error ? error.message : String(error));
      }
    };
    void refresh();
    return startUpdateAwareInterval("league-snapshot", refresh, 15_000);
  }, [desktop, clientConnected, client.activeClientPid, leagueDisconnected]);

  useGlobalRuntimeEvents({
    desktop,
    ongoingMockMode,
    clientPhase: client.phase,
    clientConnectedRef,
    setClient,
    setLeagueDisconnected,
    setLeagueError,
    clearLeagueRuntimeState,
    refreshOngoingGame,
  });

  useEffect(() => {
    if (ongoingMockMode || !desktop || page !== "matches") return;
    void refreshFriendRankings(false);
    return startUpdateAwareInterval("friend-rankings", () => refreshFriendRankings(false), 60_000);
  }, [desktop, page]);

  useEffect(() => {
    const previousPhase = leaguePhaseRef.current;
    const phase = ongoingSnapshot?.phase ?? league?.phase ?? client.phase;
    const wasActiveGamePhase = previousPhase === "champ-select"
      || previousPhase === "game-start"
      || previousPhase === "in-game";
    leaguePhaseRef.current = phase;
    if (ongoingMockMode || !desktop) return;
    const activeGamePhase = phase === "champ-select" || phase === "game-start" || phase === "in-game";
    if (activeGamePhase && !wasActiveGamePhase) {
      void refreshOngoingGame(false);
      if (settings.ongoing.autoOpenPage) setPage("ongoing");
    }
    if (previousPhase === "in-game" && phase !== "in-game" && settings.matchHistory.autoRefreshAfterGame) {
      void refreshLeague();
      void loadHistoryTo(settings.matchHistory.pageSize);
    }
  }, [client.phase, desktop, league?.phase, ongoingSnapshot?.phase, settings.ongoing.autoOpenPage, settings.matchHistory.autoRefreshAfterGame, settings.matchHistory.pageSize]);

  useEffect(() => {
    if (ongoingMockMode || !desktop || page !== "matches") return;
    if (!settings.matchHistory.backgroundHydrate || historyLoading || leagueError || !historyHasMore) return;
    if (historyLength >= matchHistoryMaxLoadCount) return;
    return scheduleTrackedIdleTask(() => {
      void loadHistoryTo(historyLength + settings.matchHistory.pageSize);
    }, 1_500, 1_500);
  }, [desktop, historyLength, historyHasMore, historyLoading, leagueError, page, settings.matchHistory.backgroundHydrate, settings.matchHistory.pageSize]);

  useEffect(() => {
    if (ongoingMockMode || !desktop || page !== "matches" || !friendRankings?.entries.length) return;
    const controller = new AbortController();
    const preload = () => {
      const candidates = [...friendRankings.entries]
        .filter((friend) => !friend.isCurrentUser && friend.id)
        .sort((left, right) => friendPreloadRank(left) - friendPreloadRank(right))
        .slice(0, 5);
      for (const friend of candidates) {
        const cacheKey = friendHistoryCacheKey(friend);
        const cached = loadFriendMatchHistoryCache(cacheKey);
        if (isFreshCache(cached, friendHistoryFreshMs) || friendPreloadKeys.current.has(cacheKey)) continue;
        friendPreloadKeys.current.add(cacheKey);
        void getFriendMatchHistory(friend.id, 0, 20, friend.platformId, controller.signal)
          .then((result) => saveFriendMatchHistoryCache(cacheKey, result.matches, result.hasMore))
          .catch(() => {
            friendPreloadKeys.current.delete(cacheKey);
          });
      }
    };
    const cancelPreload = scheduleTrackedIdleTask(preload, 1_200, 1_500);
    return () => {
      cancelPreload();
      controller.abort();
    };
  }, [desktop, friendRankings?.updatedAt, page]);

  useEffect(() => {
    if (ongoingMockMode || !desktop || !clientConnected || leagueDisconnected) return;
    void refreshOngoingGame();
    return startUpdateAwareInterval(
      "ongoing-game",
      () => refreshOngoingGame(false),
      ongoingRefreshIntervalMs(ongoingSnapshot?.phase),
    );
  }, [desktop, clientConnected, leagueDisconnected, ongoingSnapshot?.phase, settings.ongoing.enabled, settings.ongoing.matchCount, settings.ongoing.queueScope, settings.ongoing.cacheTtlMinutes, settings.ongoing.lobbyPrefetch]);

  useEffect(() => {
    if (!desktop) return;
    void setDesktopCloseStrategy(settings.app.closeStrategy);
  }, [desktop, settings.app.closeStrategy]);

  useEffect(() => {
    if (ongoingMockMode) return;
    if (currentPlayerTabReady || !pageRequiresLeague(page)) return;
    setPage("overview");
  }, [currentPlayerTabReady, page]);

  return {
    refreshOngoingGame,
  };
}
