import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type {
  CurrentGameSnapshot,
  FriendRankingEntry,
  FriendRankings,
  LeagueSnapshot,
  MatchCoreDetail,
  MatchDetail,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { getMatchCoreDetail, getMatchHistoryPage } from "../../bridge";
import {
  cacheAndReportMatchDetail,
  reportMatchDetailsToCloud,
} from "../../features/matches/matchCacheReporting";
import {
  clampMatchHistoryLoadCount,
  isTimedMatchHistoryRange,
  matchHistoryMaxLoadCount,
  matchHistoryTimedPageSize,
  matchHistoryTimeRangeCutoffMs,
  matchTimeMs,
  type MatchHistoryLoadOptions,
} from "../../features/matches/matchHistoryLoadPolicy";
import type { PlayerHistoryOpenContext } from "../../features/matches/playerHistoryOpenContext";
import type { OngoingMatchHistoryItemVM } from "../../features/ongoing/matchHistorySummaryVm";
import { mockOngoingJungleDetails } from "../../features/ongoing/ongoingMockData";
import type {
  OngoingMatchSummaryJungleContext,
  OngoingMatchSummaryState,
} from "../../features/ongoing/OngoingMatchSummaryPopover";
import {
  isFreshCache,
  loadMatchCoreCache,
  loadMatchDetailCache,
  loadMatchHistoryCache,
  matchHistoryFreshMs,
  saveMatchHistoryCache,
} from "../../match-cache";
import type { AppPage } from "../navigation";
import { ongoingMockMode } from "./appShellConstants";
import { useFriendMatchFlows } from "./useMatchFriendFlows";

// 本机战绩翻页、单局详情与对局摘要弹层编排 Hook。
export function useMatchHistoryFlows({
  league,
  leagueDisconnected,
  history,
  historyHasMore,
  historyLoading,
  listPageSize,
  loadFullDetailOnOpen,
  selectedGameId,
  detail,
  ongoingMatchSummary,
  ongoingSnapshot,
  selectedFriend,
  friendMatches,
  friendMatchesLoading,
  friendMatchesHasMore,
  matchDetailRequestId,
  friendHistoryRequestId,
  openPlayerHistoryContext,
  resetEncounter,
  canAccessPage,
  setPage,
  setHistory,
  setHistoryOwner,
  setHistoryHasMore,
  setHistoryLoading,
  setLeagueError,
  setSelectedGameId,
  setDetail,
  setDetailLoading,
  setDetailError,
  setOngoingMatchSummary,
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
  leagueDisconnected: boolean;
  history: RecentMatch[];
  historyHasMore: boolean;
  historyLoading: boolean;
  listPageSize: number;
  loadFullDetailOnOpen: boolean;
  selectedGameId?: string;
  detail?: MatchCoreDetail | MatchDetail;
  ongoingMatchSummary?: OngoingMatchSummaryState;
  ongoingSnapshot?: CurrentGameSnapshot;
  selectedFriend?: FriendRankingEntry;
  friendMatches: RecentMatch[];
  friendMatchesLoading: boolean;
  friendMatchesHasMore: boolean;
  matchDetailRequestId: MutableRefObject<number>;
  friendHistoryRequestId: MutableRefObject<number>;
  openPlayerHistoryContext: (playerId: string, context?: PlayerHistoryOpenContext) => void;
  resetEncounter: () => void;
  canAccessPage: (nextPage: AppPage) => boolean;
  setPage: Dispatch<SetStateAction<AppPage>>;
  setHistory: Dispatch<SetStateAction<RecentMatch[]>>;
  setHistoryOwner: Dispatch<SetStateAction<string>>;
  setHistoryHasMore: Dispatch<SetStateAction<boolean>>;
  setHistoryLoading: Dispatch<SetStateAction<boolean>>;
  setLeagueError: Dispatch<SetStateAction<string>>;
  setSelectedGameId: Dispatch<SetStateAction<string | undefined>>;
  setDetail: Dispatch<SetStateAction<MatchCoreDetail | MatchDetail | undefined>>;
  setDetailLoading: Dispatch<SetStateAction<boolean>>;
  setDetailError: Dispatch<SetStateAction<string>>;
  setOngoingMatchSummary: Dispatch<SetStateAction<OngoingMatchSummaryState | undefined>>;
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
  const matchDetailOpenedAt = useRef<number | undefined>(undefined);
  const ongoingMatchSummaryRequestId = useRef(0);

  useEffect(() => {
    if (!detail || !selectedGameId || matchDetailOpenedAt.current === undefined) return;
    if (import.meta.env.DEV) {
      console.info("[perf][match-detail]", `match-detail.render.ms=${Math.round(performance.now() - matchDetailOpenedAt.current)}`);
    }
    matchDetailOpenedAt.current = undefined;
  }, [detail, selectedGameId]);

  useEffect(() => {
    if (leagueDisconnected) closeOngoingMatchSummary();
  }, [leagueDisconnected]);

  async function loadHistoryTo(
    requestedCount: number,
    options: MatchHistoryLoadOptions = {},
  ): Promise<number> {
    const timedRange = isTimedMatchHistoryRange(options);
    const cutoffMs = matchHistoryTimeRangeCutoffMs(options);
    const target = timedRange ? Number.POSITIVE_INFINITY : clampMatchHistoryLoadCount(requestedCount);
    if (historyLoading) return history.length;
    const ownerKey = league?.account.puuid;
    if (!ownerKey || !league?.account.sgpServerId) {
      setHistory([]);
      setHistoryOwner("");
      setHistoryHasMore(true);
      return 0;
    }
    const cached = ownerKey ? loadMatchHistoryCache(ownerKey) : undefined;
    if (!timedRange && cached && cached.matches.length > history.length) {
      setHistoryOwner(cached.ownerKey);
      setHistory(cached.matches);
      setHistoryHasMore(cached.hasMore);
      if (cached.matches.length >= target && isFreshCache(cached, matchHistoryFreshMs)) {
        return cached.matches.length;
      }
    }
    if (!timedRange && (history.length >= target || !historyHasMore)) return history.length;
    setHistoryLoading(true);
    let collected = timedRange
      ? []
      : cached && cached.matches.length > history.length
        ? [...cached.matches]
        : [...history];
    let canLoadMore: boolean = timedRange
      ? true
      : cached && cached.matches.length > history.length
        ? cached.hasMore
        : historyHasMore;
    let sourceHasMore = canLoadMore;
    let startIndex = timedRange ? 0 : collected.length;
    try {
      while (collected.length < target && canLoadMore) {
        const pageSize = timedRange
          ? Math.max(matchHistoryTimedPageSize, Math.min(matchHistoryMaxLoadCount, requestedCount || listPageSize))
          : Math.min(listPageSize, matchHistoryMaxLoadCount - collected.length);
        const next = await getMatchHistoryPage(startIndex, pageSize);
        const ids = new Set(collected.map((match) => match.gameId));
        const additions = next.matches.filter((match) => !ids.has(match.gameId));
        collected = timedRange
          ? [...collected, ...additions]
          : [...collected, ...additions].slice(0, matchHistoryMaxLoadCount);
        sourceHasMore = next.hasMore;
        startIndex = next.endIndex + 1;
        const reachedTimeRangeBoundary = timedRange
          && cutoffMs !== undefined
          && next.matches.some((match) => matchTimeMs(match) < cutoffMs);
        canLoadMore = next.hasMore
          && additions.length > 0
          && !reachedTimeRangeBoundary
          && (timedRange || collected.length < matchHistoryMaxLoadCount);
      }
      setHistory(collected);
      setHistoryHasMore(timedRange ? sourceHasMore : canLoadMore);
      if (ownerKey && collected.length) {
        saveMatchHistoryCache({
          source: "league",
          ownerKey,
          account: league?.account,
          ranked: league?.ranked,
          champions: league?.champions,
          assets: league?.assets,
          matches: collected,
          hasMore: canLoadMore,
        });
      }
      return collected.length;
    } catch (error) {
      setLeagueError(error instanceof Error ? error.message : String(error));
      return collected.length;
    } finally {
      setHistoryLoading(false);
    }
  }

  function closeMatchDetail() {
    matchDetailRequestId.current += 1;
    setSelectedGameId(undefined);
    setDetail(undefined);
    setDetailError("");
    setDetailLoading(false);
  }

  function closeOngoingMatchSummary() {
    ongoingMatchSummaryRequestId.current += 1;
    setOngoingMatchSummary(undefined);
  }

  function openOngoingMatchSummary(
    gameId: string,
    item: OngoingMatchHistoryItemVM,
    jungle?: OngoingMatchSummaryJungleContext,
    player?: MatchRosterPlayer,
  ) {
    if (ongoingMatchSummary?.item.gameId === gameId
      && ongoingMatchSummary.item.participantPuuid === item.participantPuuid) {
      closeOngoingMatchSummary();
      return;
    }

    const requestId = ongoingMatchSummaryRequestId.current + 1;
    ongoingMatchSummaryRequestId.current = requestId;
    setOngoingMatchSummary({
      item,
      player,
      loading: true,
      error: undefined,
      jungle,
    });
    void getMatchCoreDetail({
      gameId,
      platformId: player?.platformId ?? ongoingSnapshot?.platformId ?? league?.account.sgpServerId,
      puuid: item.participantPuuid,
      expectedSource: item.source,
    }).then((nextDetail) => {
      if (ongoingMatchSummaryRequestId.current !== requestId) return;
      setOngoingMatchSummary((current) => current?.item === item
        ? { ...current, detail: nextDetail, loading: false }
        : current);
    }).catch((error) => {
      if (ongoingMatchSummaryRequestId.current !== requestId) return;
      setOngoingMatchSummary((current) => current?.item === item
        ? { ...current, loading: false, error: error instanceof Error ? error.message : String(error) }
        : current);
    });
  }

  async function openMatch(gameId: string, targetPlayer?: MatchRosterPlayer, matchSource?: "lcu" | "sgp") {
    if (ongoingMockMode) {
      if (selectedGameId === gameId && !targetPlayer) {
        closeMatchDetail();
        return;
      }
      const mockDetail = mockOngoingJungleDetails.find((item) => item.gameId === gameId);
      if (!mockDetail) {
        setToast(`测试对局：${gameId}`);
        return;
      }
      setPage("matches");
      setSelectedGameId(gameId);
      setDetail(mockDetail);
      setDetailError("");
      setDetailLoading(false);
      return;
    }
    if (!league?.account.puuid || !league.account.sgpServerId) {
      closeMatchDetail();
      void canAccessPage("matches");
      return;
    }
    setPage("matches");
    if (selectedGameId === gameId && !targetPlayer) {
      closeMatchDetail();
      return;
    }
    const requestId = matchDetailRequestId.current + 1;
    matchDetailRequestId.current = requestId;
    matchDetailOpenedAt.current = performance.now();
    const isFriendMatch = Boolean(targetPlayer || (selectedFriend && !selectedFriend.isCurrentUser));
    const detailRequest = isFriendMatch
      ? {
        gameId,
        platformId: targetPlayer?.platformId ?? selectedFriend?.platformId,
        puuid: targetPlayer?.puuid ?? selectedFriend?.id,
        expectedSource: matchSource ?? "sgp" as const,
      }
      : {
        gameId,
        platformId: league.account.sgpServerId,
        puuid: league.account.puuid,
      };
    const platformId = detailRequest.platformId ?? "unknown";
    const cachedFullDetail = targetPlayer ? undefined : loadMatchDetailCache({ platformId, gameId });
    const cachedCore = cachedFullDetail
      ? undefined
      : targetPlayer ? undefined : loadMatchCoreCache({ platformId, gameId });
    const cached = cachedFullDetail ?? cachedCore;
    const reportOptions = { regionHint: isFriendMatch ? targetPlayer?.region ?? selectedFriend?.region : league?.account.region, platformId };
    if (cachedFullDetail) reportMatchDetailsToCloud([cachedFullDetail], reportOptions);
    setSelectedGameId(gameId);
    setDetail(cached);
    setDetailError("");
    setDetailLoading(!cached);
    if (cached && !loadFullDetailOnOpen) return;
    try {
      const nextCore = await getMatchCoreDetail(detailRequest);
      if (matchDetailRequestId.current !== requestId) return;
      cacheAndReportMatchDetail(nextCore, reportOptions);
      setDetail(nextCore);
    } catch (error) {
      if (matchDetailRequestId.current !== requestId) return;
      if (!cached) setDetailError(error instanceof Error ? error.message : String(error));
    } finally {
      if (matchDetailRequestId.current === requestId) setDetailLoading(false);
    }
  }

  const friendFlows = useFriendMatchFlows({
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
  });

  return {
    loadHistoryTo,
    closeMatchDetail,
    closeOngoingMatchSummary,
    openOngoingMatchSummary,
    openMatch,
    ...friendFlows,
  };
}
