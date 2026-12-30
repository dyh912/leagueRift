import { useCallback, useMemo, useRef, useState } from "react";
import type {
  CurrentGameSnapshot,
  FriendRankingEntry,
  FriendRankings,
  GameClientState,
  LeagueSnapshot,
  MatchCoreDetail,
  MatchDetail,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { useEncounterRuntime } from "../../features/encounters/useEncounterRuntime";
import { useJungleAnalysis } from "../../features/matches/useJungleAnalysis";
import { usePlayerHistoryNavigation } from "../../features/matches/usePlayerHistoryNavigation";
import { OngoingGamePrefetchService } from "../../features/ongoing/OngoingGamePrefetchService";
import type { OngoingMatchSummaryState } from "../../features/ongoing/OngoingMatchSummaryPopover";
import {
  mockChampionNames,
  mockLeagueSnapshot,
  mockOngoingJungleDetails,
  mockOngoingMatches,
  mockOngoingSnapshot,
} from "../../features/ongoing/ongoingMockData";
import {
  loadDisplaySettings,
  type OngoingDisplaySettings,
} from "../../features/ongoing/OngoingReadOnlyModel";
import { useOngoingAnalysisDraft } from "../../features/ongoing/useOngoingAnalysisDraft";
import { useAppSettings } from "../../features/settings/settings.store";
import type { SettingsCategory } from "../../features/settings/settingsCategories";
import { useAppToast } from "../../ui/toast/useAppToast";
import {
  isLeagueClientConnected,
  localMatchCacheInfo,
  type RecentMatchCacheInfo,
} from "../appRuntime";
import { useAppBootstrap } from "../bootstrap/useAppBootstrap";
import { createLocalLeagueRuntime } from "../localLeagueRuntime";
import type { AppPage } from "../navigation";
import {
  initialClient,
  ongoingMockMode,
  ongoingMockStartPage,
} from "./appShellConstants";

// 应用主壳层核心状态、引用与本机运行时装配 Hook。
export function useLeagueRiftShellState() {
  const [page, setPage] = useState<AppPage>(ongoingMockMode ? ongoingMockStartPage : "overview");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeSettingsCategory, setActiveSettingsCategory] = useState<SettingsCategory>("general");
  const settings = useAppSettings();
  const [desktop, setDesktop] = useState(false);
  const [client, setClient] = useState<GameClientState>(initialClient);
  const [league, setLeague] = useState<LeagueSnapshot | undefined>(ongoingMockMode ? mockLeagueSnapshot : undefined);
  const [leagueDisconnected, setLeagueDisconnected] = useState(false);
  const [leagueError, setLeagueError] = useState("");
  const [history, setHistory] = useState<RecentMatch[]>(ongoingMockMode ? mockOngoingMatches : []);
  const [recentMatches, setRecentMatches] = useState<RecentMatch[]>(ongoingMockMode ? mockOngoingMatches.slice(0, 20) : []);
  const [matchCacheInfo, setMatchCacheInfo] = useState<RecentMatchCacheInfo | undefined>(
    ongoingMockMode ? () => localMatchCacheInfo(mockOngoingMatches, Date.now()) : undefined,
  );
  const [historyOwner, setHistoryOwner] = useState(ongoingMockMode ? mockLeagueSnapshot.account.puuid : "");
  const [historyHasMore, setHistoryHasMore] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [detail, setDetail] = useState<MatchCoreDetail | MatchDetail>();
  const [selectedGameId, setSelectedGameId] = useState<string>();
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [ongoingMatchSummary, setOngoingMatchSummary] = useState<OngoingMatchSummaryState>();
  const [friendRankings, setFriendRankings] = useState<FriendRankings>();
  const [friendRankingsLoading, setFriendRankingsLoading] = useState(false);
  const [friendRankingsError, setFriendRankingsError] = useState("");
  const [selectedFriend, setSelectedFriend] = useState<FriendRankingEntry>();
  const playerHistoryNavigation = usePlayerHistoryNavigation(selectedFriend?.id);
  const [friendMatches, setFriendMatches] = useState<RecentMatch[]>([]);
  const [friendMatchesLoading, setFriendMatchesLoading] = useState(false);
  const [friendMatchesError, setFriendMatchesError] = useState("");
  const [friendMatchesHasMore, setFriendMatchesHasMore] = useState(false);
  const [ongoingSnapshot, setOngoingSnapshot] = useState<CurrentGameSnapshot | undefined>(
    ongoingMockMode ? mockOngoingSnapshot : undefined,
  );
  const ongoingAnalysis = useOngoingAnalysisDraft(ongoingSnapshot, [client.phase, league?.phase ?? ""], settings.ongoing);
  const [ongoingLoading, setOngoingLoading] = useState(false);
  const [ongoingError, setOngoingError] = useState("");
  const [ongoingDisplaySettings, setOngoingDisplaySettings] = useState<OngoingDisplaySettings>(loadDisplaySettings);
  const friendHistoryRequestId = useRef(0);
  const matchDetailRequestId = useRef(0);
  const ongoingPrefetchService = useRef(new OngoingGamePrefetchService());
  const clientConnectedRef = useRef(false);
  const [localApiMessage, setLocalApiMessage] = useState("");
  const { toast, showToast } = useAppToast();
  const setToast = useCallback((message: string) => {
    showToast(message);
  }, [showToast]);

  const { jungleAnalysisByPuuid, setJungleAnalysisByPuuid, jungleAnalysisRequestIds, requestJungleAnalysisByPuuid } = useJungleAnalysis({
    desktop,
    enabled: !leagueDisconnected && (isLeagueClientConnected(client) || ongoingMockMode),
    page,
    league,
    historyOwner,
    history,
    historyLoading,
    selectedFriend,
    friendMatches,
    friendMatchesLoading,
    ongoingSnapshot: ongoingAnalysis.snapshot,
    mockDetails: ongoingMockMode ? mockOngoingJungleDetails : undefined,
  });

  const localLeagueRuntime = createLocalLeagueRuntime({
    desktop,
    history,
    historyOwner,
    clientConnectedRef,
    matchDetailRequestId,
    friendHistoryRequestId,
    jungleAnalysisRequestIds,
    ongoingPrefetchService,
    setClient,
    setLeague,
    setLeagueDisconnected,
    setLeagueError,
    setHistory,
    setHistoryOwner,
    setHistoryHasMore,
    setHistoryLoading,
    setRecentMatches,
    setMatchCacheInfo,
    setSelectedGameId,
    setDetail,
    setDetailLoading,
    setDetailError,
    setSelectedFriend,
    setFriendMatches,
    setFriendMatchesLoading,
    setFriendMatchesError,
    setFriendMatchesHasMore,
    setOngoingSnapshot,
    setOngoingLoading,
    setOngoingError,
    setJungleAnalysisByPuuid,
    setPage,
    setToast,
  });

  const championNames = useMemo(
    () => ongoingMockMode
      ? mockChampionNames
      : new Map((league?.champions ?? []).map((champion) => [champion.id, champion.name])),
    [league?.champions],
  );

  const { encounterPage, encounterLoading, encounterError, loadEncounterPage, resetEncounter } = useEncounterRuntime({
    league,
    selectedFriend,
    history,
    friendMatches,
    desktop,
    ongoingMockMode,
  });

  useAppBootstrap({
    desktop,
    ongoingMockMode,
    language: settings.app.language,
    theme: settings.app.theme,
    clientConnectedRef,
    clearLeagueRuntimeState: localLeagueRuntime.clear,
    setDesktop,
    setClient,
    setRecentMatches,
    setMatchCacheInfo,
    setLocalApiMessage,
  });

  const clientConnected = isLeagueClientConnected(client);
  const currentPlayerTabReady = ongoingMockMode
    ? Boolean(league?.account.puuid)
    : Boolean(!leagueDisconnected && league?.account.puuid && league.account.sgpServerId);
  const leagueAccessReady = currentPlayerTabReady || ongoingMockMode;

  return {
    page,
    setPage,
    settingsOpen,
    setSettingsOpen,
    activeSettingsCategory,
    setActiveSettingsCategory,
    settings,
    desktop,
    client,
    setClient,
    league,
    leagueDisconnected,
    setLeagueDisconnected,
    leagueError,
    setLeagueError,
    history,
    setHistory,
    recentMatches,
    matchCacheInfo,
    historyOwner,
    setHistoryOwner,
    historyHasMore,
    setHistoryHasMore,
    historyLoading,
    setHistoryLoading,
    detail,
    setDetail,
    selectedGameId,
    setSelectedGameId,
    detailLoading,
    setDetailLoading,
    detailError,
    setDetailError,
    ongoingMatchSummary,
    setOngoingMatchSummary,
    friendRankings,
    setFriendRankings,
    friendRankingsLoading,
    setFriendRankingsLoading,
    friendRankingsError,
    setFriendRankingsError,
    selectedFriend,
    setSelectedFriend,
    playerHistoryNavigation,
    friendMatches,
    setFriendMatches,
    friendMatchesLoading,
    setFriendMatchesLoading,
    friendMatchesError,
    setFriendMatchesError,
    friendMatchesHasMore,
    setFriendMatchesHasMore,
    ongoingSnapshot,
    setOngoingSnapshot,
    ongoingAnalysis,
    ongoingLoading,
    setOngoingLoading,
    ongoingError,
    setOngoingError,
    ongoingDisplaySettings,
    setOngoingDisplaySettings,
    friendHistoryRequestId,
    matchDetailRequestId,
    ongoingPrefetchService,
    clientConnectedRef,
    localApiMessage,
    toast,
    showToast,
    setToast,
    jungleAnalysisByPuuid,
    requestJungleAnalysisByPuuid,
    localLeagueRuntime,
    championNames,
    encounterPage,
    encounterLoading,
    encounterError,
    loadEncounterPage,
    resetEncounter,
    clientConnected,
    currentPlayerTabReady,
    leagueAccessReady,
  };
}
