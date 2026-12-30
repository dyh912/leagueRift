import { lazy, Suspense, useEffect } from "react";
import type { JungleRequest } from "../features/matches/jungleAnalysisRuntime";
import { mockLeagueSnapshot } from "../features/ongoing/ongoingMockData";
import {
  saveDisplaySettings,
  type OngoingDisplaySettings,
} from "../features/ongoing/OngoingReadOnlyModel";
import { CloseStrategyDialog } from "../features/settings/CloseStrategyDialog";
import { normalizeMatchHistoryPageSize } from "../features/settings/settings.defaults";
import { updateAppSettingsSection } from "../features/settings/settings.store";
import type { SettingsCategory } from "../features/settings/settingsCategories";
import { UpdateRuntime } from "../features/update/UpdateRuntime";
import { AppSidebar } from "../layout/AppSidebar";
import { DesktopWindowFrame } from "../layout/DesktopWindowFrame";
import { ThemeEffects } from "../layout/ThemeEffects";
import { markDesktopPerformance } from "../performance/DesktopPerformanceMonitor";
import { AppToast } from "../ui/toast/AppToast";
import { AppPageContent } from "./AppPageContent";
import { pageRequiresLeague } from "./appRuntime";
import type { AppPage } from "./navigation";
import { ongoingMockMode } from "./shell/appShellConstants";
import { useAppRuntimeEffects } from "./shell/useAppRuntimeEffects";
import { useLeagueRiftShellState } from "./shell/useLeagueRiftShellState";
import { useMatchHistoryFlows } from "./shell/useMatchHistoryFlows";

const SettingsModal = lazy(() => import("../features/settings/SettingsModal").then((module) => ({ default: module.SettingsModal })));

export function LeagueRiftApp() {
  useEffect(() => {
    markDesktopPerformance("startup", "react-first-mount");
  }, []);

  const shell = useLeagueRiftShellState();

  function openSettings(category: SettingsCategory = "general") {
    shell.setActiveSettingsCategory(category);
    shell.setSettingsOpen(true);
  }

  function canAccessPage(nextPage: AppPage): boolean {
    if (!ongoingMockMode && pageRequiresLeague(nextPage) && !shell.currentPlayerTabReady) {
      shell.setPage("overview");
      shell.setToast("请先登录并接入英雄联盟客户端");
      return false;
    }
    return true;
  }

  const matchFlows = useMatchHistoryFlows({
    league: shell.league,
    leagueDisconnected: shell.leagueDisconnected,
    history: shell.history,
    historyHasMore: shell.historyHasMore,
    historyLoading: shell.historyLoading,
    listPageSize: shell.settings.matchHistory.pageSize,
    loadFullDetailOnOpen: shell.settings.matchHistory.loadFullDetailOnOpen,
    selectedGameId: shell.selectedGameId,
    detail: shell.detail,
    ongoingMatchSummary: shell.ongoingMatchSummary,
    ongoingSnapshot: shell.ongoingAnalysis.snapshot,
    selectedFriend: shell.selectedFriend,
    friendMatches: shell.friendMatches,
    friendMatchesLoading: shell.friendMatchesLoading,
    friendMatchesHasMore: shell.friendMatchesHasMore,
    matchDetailRequestId: shell.matchDetailRequestId,
    friendHistoryRequestId: shell.friendHistoryRequestId,
    openPlayerHistoryContext: shell.playerHistoryNavigation.open,
    resetEncounter: shell.resetEncounter,
    canAccessPage,
    setPage: shell.setPage,
    setHistory: shell.setHistory,
    setHistoryOwner: shell.setHistoryOwner,
    setHistoryHasMore: shell.setHistoryHasMore,
    setHistoryLoading: shell.setHistoryLoading,
    setLeagueError: shell.setLeagueError,
    setSelectedGameId: shell.setSelectedGameId,
    setDetail: shell.setDetail,
    setDetailLoading: shell.setDetailLoading,
    setDetailError: shell.setDetailError,
    setOngoingMatchSummary: shell.setOngoingMatchSummary,
    setFriendRankings: shell.setFriendRankings,
    setFriendRankingsLoading: shell.setFriendRankingsLoading,
    setFriendRankingsError: shell.setFriendRankingsError,
    setSelectedFriend: shell.setSelectedFriend,
    setFriendMatches: shell.setFriendMatches,
    setFriendMatchesLoading: shell.setFriendMatchesLoading,
    setFriendMatchesError: shell.setFriendMatchesError,
    setFriendMatchesHasMore: shell.setFriendMatchesHasMore,
    setToast: shell.setToast,
  });

  useAppRuntimeEffects({
    desktop: shell.desktop,
    client: shell.client,
    clientConnected: shell.clientConnected,
    league: shell.league,
    leagueDisconnected: shell.leagueDisconnected,
    leagueError: shell.leagueError,
    currentPlayerTabReady: shell.currentPlayerTabReady,
    page: shell.page,
    settings: shell.settings,
    historyLength: shell.history.length,
    historyHasMore: shell.historyHasMore,
    historyLoading: shell.historyLoading,
    friendRankings: shell.friendRankings,
    ongoingSnapshot: shell.ongoingSnapshot,
    clientConnectedRef: shell.clientConnectedRef,
    ongoingPrefetchService: shell.ongoingPrefetchService,
    clearLeagueRuntimeState: shell.localLeagueRuntime.clear,
    refreshLeague: shell.localLeagueRuntime.refreshLeague,
    applyLeagueSnapshot: shell.localLeagueRuntime.applySnapshot,
    loadHistoryTo: matchFlows.loadHistoryTo,
    refreshFriendRankings: matchFlows.refreshFriendRankings,
    setPage: shell.setPage,
    setClient: shell.setClient,
    setLeagueDisconnected: shell.setLeagueDisconnected,
    setLeagueError: shell.setLeagueError,
    setHistory: shell.setHistory,
    setOngoingSnapshot: shell.setOngoingSnapshot,
    setOngoingLoading: shell.setOngoingLoading,
    setOngoingError: shell.setOngoingError,
    setToast: shell.setToast,
  });

  function requestMatchJungleDetails(request?: string | JungleRequest) {
    shell.requestJungleAnalysisByPuuid(request ?? shell.league?.account.puuid ?? shell.historyOwner);
  }

  function requestFriendJungleDetails(request?: string | JungleRequest) {
    shell.requestJungleAnalysisByPuuid(request ?? shell.selectedFriend?.id);
  }

  function navigateApp(nextPage: AppPage) {
    if (!canAccessPage(nextPage)) return;
    if (nextPage !== "ongoing" && shell.ongoingMatchSummary) matchFlows.closeOngoingMatchSummary();
    shell.setPage(nextPage);
  }

  function changeOngoingDisplaySettings(next: OngoingDisplaySettings) {
    shell.setOngoingDisplaySettings(next);
    saveDisplaySettings(next);
  }

  return <DesktopWindowFrame variant="app">
    <div className="app-shell ui-app-shell">
      <ThemeEffects enabled page={shell.page} theme={shell.settings.app.theme}/>
      <AppSidebar
        maskIdentity={shell.settings.app.maskIdentity}
        page={shell.page}
        leagueConnected={shell.leagueAccessReady}
        accountName={ongoingMockMode ? mockLeagueSnapshot.account.gameName : shell.league?.account.gameName}
        accountTagLine={ongoingMockMode ? mockLeagueSnapshot.account.tagLine : shell.league?.account.tagLine}
        accountProfileIconId={ongoingMockMode ? mockLeagueSnapshot.account.profileIconId : shell.league?.account.profileIconId}
        clientPhase={ongoingMockMode ? "champ-select" : shell.league?.phase ?? shell.client.phase}
        onNavigate={navigateApp}
        onOpenSettings={() => openSettings("general")}
        onConnect={() => void shell.localLeagueRuntime.launch("wegame")}
        onRestartLeagueUx={() => void shell.localLeagueRuntime.restartUx()}
        onDisconnectLeague={shell.localLeagueRuntime.disconnect}
      />
      <div className="ui-main-frame">
        <main className="main-content">
          <div className="ui-main-scroll">
            <AppPageContent
              page={shell.page}
              overview={{
                league: shell.league,
                leagueReady: shell.leagueAccessReady,
                client: shell.client,
                desktop: shell.desktop,
                error: shell.leagueError,
                championNames: shell.championNames,
                onOpenMatches: () => navigateApp("matches"),
                onOpenDetail: (id) => void matchFlows.openMatch(id),
                onReconnect: () => void shell.localLeagueRuntime.refreshLeague(),
                onLaunchClient: shell.localLeagueRuntime.launch,
                recentMatches: shell.recentMatches,
              }}
              ongoing={{
                snapshot: shell.ongoingAnalysis.snapshot,
                analysisDraft: shell.ongoingAnalysis.draft,
                onExitSimulation: shell.ongoingAnalysis.exit,
                loading: shell.ongoingAnalysis.draft ? false : shell.ongoingLoading,
                error: shell.ongoingAnalysis.draft ? undefined : shell.ongoingError,
                championNames: shell.championNames,
                opggSettings: shell.settings.ongoing.opgg,
                jungleAnalysisByPuuid: shell.jungleAnalysisByPuuid,
                displaySettings: shell.ongoingDisplaySettings,
                onDisplaySettingsChange: changeOngoingDisplaySettings,
                onRequestJungleAnalysis: shell.requestJungleAnalysisByPuuid,
                onOpenPlayer: (player, context) => {
                  navigateApp("matches");
                  void matchFlows.selectMatchPlayer(player, context);
                },
                onOpenMatch: (gameId, item, jungle, player) => void matchFlows.openOngoingMatchSummary(gameId, item, jungle, player),
                onOpenEncounterMatch: (gameId) => void matchFlows.openMatch(gameId),
                matchSummary: shell.ongoingMatchSummary,
                onCloseMatchSummary: matchFlows.closeOngoingMatchSummary,
                onOpenFullMatch: (gameId, player, source) => {
                  matchFlows.closeOngoingMatchSummary();
                  if (player) matchFlows.selectMatchPlayer(player);
                  void matchFlows.openMatch(gameId, player, source);
                },
              }}
              matches={{
                onAnalyze: (draft) => {
                  if (shell.ongoingAnalysis.start(draft)) {
                    matchFlows.closeOngoingMatchSummary();
                    shell.setPage("ongoing");
                  } else {
                    shell.setToast("真实对局正在进行，优先展示当前对局");
                  }
                },
                league: shell.league,
                matches: shell.history,
                championNames: shell.championNames,
                pageSize: shell.settings.matchHistory.pageSize,
                hasMore: shell.historyHasMore,
                loading: shell.historyLoading,
                error: shell.leagueError,
                matchCacheInfo: shell.matchCacheInfo,
                onRequestCount: matchFlows.loadHistoryTo,
                onPageSizeChange: (size) => updateAppSettingsSection("matchHistory", {
                  pageSize: normalizeMatchHistoryPageSize(size),
                }),
                onOpen: (id) => void matchFlows.openMatch(id),
                onRetry: () => void shell.localLeagueRuntime.refreshLeague(),
                selectedGameId: shell.selectedGameId,
                detail: shell.detail,
                detailLoading: shell.detailLoading,
                detailError: shell.detailError,
                onCloseDetail: matchFlows.closeMatchDetail,
                jungleAnalysisByPuuid: shell.jungleAnalysisByPuuid,
                onRequestJungleDetails: requestMatchJungleDetails,
                friendRankings: shell.friendRankings,
                friendRankingsLoading: shell.friendRankingsLoading,
                friendRankingsError: shell.friendRankingsError,
                onRefreshFriendRankings: () => void matchFlows.refreshFriendRankings(true),
                selectedFriend: shell.selectedFriend,
                playerHistoryOpenContext: shell.playerHistoryNavigation.context,
                friendMatches: shell.friendMatches,
                friendMatchesLoading: shell.friendMatchesLoading,
                friendMatchesError: shell.friendMatchesError,
                friendMatchesHasMore: shell.friendMatchesHasMore,
                onRequestFriendJungleDetails: requestFriendJungleDetails,
                onSelectFriend: (friend) => void matchFlows.selectFriend(friend),
                onOpenPlayer: (player, context) => void matchFlows.selectMatchPlayer(player, context),
                onSearchPlayer: (query, region) => matchFlows.searchAndSelectPlayer(query, region),
                onCloseFriend: () => {
                  shell.friendHistoryRequestId.current += 1;
                  shell.setSelectedFriend(undefined);
                  shell.setFriendMatches([]);
                  shell.setFriendMatchesError("");
                  matchFlows.closeMatchDetail();
                },
                onLoadMoreFriendMatches: () => void matchFlows.loadMoreFriendMatches(),
                encounterPage: shell.encounterPage,
                encounterLoading: shell.encounterLoading,
                encounterError: shell.encounterError,
                onEncounterPageChange: (nextPage) => void shell.loadEncounterPage(nextPage),
              }}
              tools={{
                onNotice: shell.setToast,
              }}
            />
          </div>
        </main>
      </div>
      {shell.toast && <AppToast {...shell.toast} />}
      <UpdateRuntime desktop={shell.desktop}/>
      <CloseStrategyDialog/>
      {shell.settingsOpen && <Suspense fallback={<div className="settings-modal-fallback" role="status">正在加载设置中心…</div>}>
        <SettingsModal
          activeCategory={shell.activeSettingsCategory}
          onCategoryChange={shell.setActiveSettingsCategory}
          onClose={() => shell.setSettingsOpen(false)}
          desktop={shell.desktop}
          client={shell.client}
          league={shell.league}
          localApiMessage={shell.localApiMessage}
          settings={shell.settings}
          ongoingDisplaySettings={shell.ongoingDisplaySettings}
          onNotice={shell.setToast}
          updateSection={updateAppSettingsSection}
          onOngoingDisplaySettingsChange={changeOngoingDisplaySettings}
          onConnect={() => void shell.localLeagueRuntime.launch("wegame")}
        />
      </Suspense>}
    </div>
  </DesktopWindowFrame>;
}
