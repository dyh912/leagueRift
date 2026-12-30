import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ClientInstallationKind, CurrentGameSnapshot, FriendRankingEntry, GameClientState, LeagueSnapshot, MatchCoreDetail, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { getClientState, getLeagueSnapshot, launchClientInstallation, restartLeagueUx } from "../bridge";
import { clearMatchDetailCache, mergeMatches, saveLeagueSnapshotCache } from "../match-cache";
import { clearJungleAnalysisCache, type JungleAnalysisByPuuid } from "../features/matches/jungleAnalysisRuntime";
import { matchHistoryMaxLoadCount } from "../features/matches/matchHistoryLoadPolicy";
import { localMatchCacheInfoFromSnapshot, isLeagueClientConnected, isLeagueUnavailableError, pageRequiresLeague, type RecentMatchCacheInfo } from "./appRuntime";
import type { AppPage } from "./navigation";
import type { OngoingGamePrefetchService } from "../features/ongoing/OngoingGamePrefetchService";

type Setter<T> = Dispatch<SetStateAction<T>>;

type Params = {
  desktop: boolean;
  history: RecentMatch[];
  historyOwner: string;
  clientConnectedRef: MutableRefObject<boolean>;
  matchDetailRequestId: MutableRefObject<number>;
  friendHistoryRequestId: MutableRefObject<number>;
  jungleAnalysisRequestIds: MutableRefObject<Map<string, number>>;
  ongoingPrefetchService: MutableRefObject<OngoingGamePrefetchService>;
  setClient: Setter<GameClientState>;
  setLeague: Setter<LeagueSnapshot | undefined>;
  setLeagueDisconnected: Setter<boolean>;
  setLeagueError: Setter<string>;
  setHistory: Setter<RecentMatch[]>;
  setHistoryOwner: Setter<string>;
  setHistoryHasMore: Setter<boolean>;
  setHistoryLoading: Setter<boolean>;
  setRecentMatches: Setter<RecentMatch[]>;
  setMatchCacheInfo: Setter<RecentMatchCacheInfo | undefined>;
  setSelectedGameId: Setter<string | undefined>;
  setDetail: Setter<MatchCoreDetail | MatchDetail | undefined>;
  setDetailLoading: Setter<boolean>;
  setDetailError: Setter<string>;
  setSelectedFriend: Setter<FriendRankingEntry | undefined>;
  setFriendMatches: Setter<RecentMatch[]>;
  setFriendMatchesLoading: Setter<boolean>;
  setFriendMatchesError: Setter<string>;
  setFriendMatchesHasMore: Setter<boolean>;
  setOngoingSnapshot: Setter<CurrentGameSnapshot | undefined>;
  setOngoingLoading: Setter<boolean>;
  setOngoingError: Setter<string>;
  setJungleAnalysisByPuuid: Setter<JungleAnalysisByPuuid>;
  setPage: Setter<AppPage>;
  setToast: (message: string) => void;
};

export function createLocalLeagueRuntime(params: Params) {
  function clear(message = "", options: { clearPersistentDetails?: boolean } = {}) {
    params.matchDetailRequestId.current += 1;
    params.friendHistoryRequestId.current += 1;
    params.jungleAnalysisRequestIds.current.clear();
    params.ongoingPrefetchService.current.reset();
    params.setLeague(undefined);
    params.setHistory([]);
    params.setHistoryOwner("");
    params.setHistoryHasMore(true);
    params.setHistoryLoading(false);
    params.setSelectedGameId(undefined);
    params.setDetail(undefined);
    params.setDetailLoading(false);
    params.setDetailError("");
    params.setSelectedFriend(undefined);
    params.setFriendMatches([]);
    params.setFriendMatchesLoading(false);
    params.setFriendMatchesError("");
    params.setFriendMatchesHasMore(false);
    params.setOngoingSnapshot(undefined);
    params.setOngoingLoading(false);
    params.setOngoingError("");
    params.setJungleAnalysisByPuuid({});
    params.setPage((current) => pageRequiresLeague(current) ? "overview" : current);
    if (options.clearPersistentDetails) {
      clearMatchDetailCache();
      clearJungleAnalysisCache();
    }
    if (message) params.setLeagueError(message);
  }

  function applySnapshot(snapshot: LeagueSnapshot, replaceHistory = false) {
    const sgpServerId = snapshot.account.sgpServerId ?? snapshot.account.region;
    if (!snapshot.account.puuid || !sgpServerId) {
      clear("已连接客户端，但缺少当前玩家 PUUID 或 SGP 大区");
      return;
    }
    const normalizedSnapshot = { ...snapshot, account: { ...snapshot.account, sgpServerId } };
    const sameOwner = params.historyOwner === normalizedSnapshot.account.puuid;
    const nextHistory = replaceHistory || !sameOwner ? normalizedSnapshot.matches : mergeMatches(normalizedSnapshot.matches, params.history);
    params.setLeague(normalizedSnapshot);
    params.setLeagueError("");
    params.setLeagueDisconnected(false);
    params.setRecentMatches(normalizedSnapshot.matches.slice(0, 20));
    params.setMatchCacheInfo(localMatchCacheInfoFromSnapshot(normalizedSnapshot));
    if (replaceHistory || !sameOwner) {
      params.setHistoryOwner(normalizedSnapshot.account.puuid);
      params.setHistory(nextHistory);
    } else if (nextHistory.length !== params.history.length || nextHistory[0]?.gameId !== params.history[0]?.gameId) {
      params.setHistory(nextHistory);
    }
    const hasMore = nextHistory.length < matchHistoryMaxLoadCount && normalizedSnapshot.matches.length >= 20;
    params.setHistoryHasMore(hasMore);
    saveLeagueSnapshotCache(normalizedSnapshot, nextHistory, hasMore);
  }

  async function refreshLeague() {
    params.setLeagueDisconnected(false);
    try {
      applySnapshot(await getLeagueSnapshot(), true);
    } catch (error) {
      if (isLeagueUnavailableError(error)) return clear("英雄联盟客户端未连接", { clearPersistentDetails: true });
      params.setLeagueError(error instanceof Error ? error.message : String(error));
    }
  }

  async function refreshClientState() {
    try {
      const client = await getClientState();
      params.clientConnectedRef.current = isLeagueClientConnected(client);
      params.setClient(client);
    } catch (error) {
      params.setToast(error instanceof Error ? error.message : String(error));
    }
  }

  function scheduleClientStateRefresh() {
    [1_200, 3_000, 6_000, 10_000].forEach((delay) => window.setTimeout(() => void refreshClientState(), delay));
  }

  async function launch(kind: ClientInstallationKind): Promise<boolean> {
    if (!params.desktop) {
      params.setToast("游戏客户端连接仅在 Windows 桌面端可用");
      return false;
    }
    try {
      await launchClientInstallation(kind);
      params.setLeagueDisconnected(false);
      params.setToast(`已启动 ${kind === "tcls" ? "TCLS 客户端" : kind === "riot" ? "Riot Client" : "WeGame"}`);
      scheduleClientStateRefresh();
      return true;
    } catch (error) {
      params.setToast(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  async function restartUx() {
    if (!params.desktop) return params.setToast("重启 UX 仅在 Windows 桌面端可用");
    try {
      await restartLeagueUx();
      params.setToast("已重启英雄联盟客户端 UX");
      params.setLeagueDisconnected(false);
      window.setTimeout(() => {
        void getClientState().then(params.setClient).catch(() => undefined);
        void refreshLeague();
      }, 1800);
    } catch (error) {
      params.setToast(error instanceof Error ? error.message : String(error));
    }
  }

  function disconnect() {
    params.setLeagueDisconnected(true);
    clear("已断开当前英雄联盟客户端账号显示", { clearPersistentDetails: true });
    params.setToast("已断开当前英雄联盟客户端账号显示");
  }

  return { applySnapshot, clear, disconnect, launch, refreshLeague, restartUx };
}
