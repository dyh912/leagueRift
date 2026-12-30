import { useEffect, useMemo, useRef, useState } from "react";
import { championName } from "../../../game-data";
import { getAppSettings } from "../../settings/settings.store";
import { loadArenaAugmentList } from "../../static-data/arena/arenaAugmentRegistry";
import type { ArenaAugmentView } from "../../static-data/arena/arenaAugmentTypes";
import { invalidateCareerPrivacyCache } from "../careerPrivacyState";
import { isJungleSummary } from "../jungleAnalysisRuntime";
import { normalizePuuidKey } from "../jungleAnalysisService";
import {
  defaultMatchFilters,
  type FilterMode,
  type MatchHistoryFilterState,
} from "../MatchFilterPopover";
import {
  matchHistoryMaxLoadCount,
  matchHistoryTimedPageSize,
  matchHistoryTimeRangeKey,
  type MatchHistoryLoadOptions,
} from "../matchHistoryLoadPolicy";
import {
  collectEncounters,
  filterActiveCount,
  filterSummary,
  matchBelongsToMode,
  matchPassesFilters,
  type MatchHistoryPageProps,
  type MatchMode,
  type MatchSection,
} from "../matchHistorySupport";
import { useMatchHistorySearch } from "./useMatchHistorySearch";

// 战绩页筛选、分页与数据索引编排 Hook。
export function useMatchHistoryController({
  matches,
  championNames,
  pageSize,
  hasMore,
  loading,
  error,
  onRequestCount,
  onPageSizeChange,
  selectedGameId,
  onCloseDetail,
  jungleAnalysisByPuuid,
  onRequestJungleDetails,
  friendRankings,
  selectedFriend,
  onSelectFriend,
  onCloseFriend,
  onOpenPlayer,
  onSearchPlayer,
  league,
}: MatchHistoryPageProps) {
  const [section, setSection] = useState<MatchSection>(() => selectedFriend ? "friends" : "overview");
  const [mode, setMode] = useState<MatchMode>(() => getAppSettings().matchHistory.defaultMode ?? "all");
  const [filterMode, setFilterMode] = useState<FilterMode>("simple");
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [filters, setFilters] = useState<MatchHistoryFilterState>(defaultMatchFilters);
  const [friendChampionFilter, setFriendChampionFilter] = useState<number | undefined>();
  const [currentPage, setCurrentPage] = useState(1);
  const pendingNextPage = useRef(false);
  const requestedTimeRangeKey = useRef("");
  const [communityDragonAugments, setCommunityDragonAugments] = useState<ArenaAugmentView[]>([]);

  const championAliases = useMemo(() => {
    const aliases = new Map<number, string>();
    for (const champion of league?.champions ?? []) {
      if (champion.alias) aliases.set(champion.id, champion.alias);
    }
    return aliases;
  }, [league?.champions]);

  const activeFilterCount = filterActiveCount(filters);
  const historyLoadOptions = useMemo<MatchHistoryLoadOptions>(() => ({
    timeRange: filters.timeRange,
    customStart: filters.customStart,
    customEnd: filters.customEnd,
  }), [filters.customEnd, filters.customStart, filters.timeRange]);
  const activeTimeRangeKey = matchHistoryTimeRangeKey(historyLoadOptions);

  useEffect(() => {
    invalidateCareerPrivacyCache();
  }, [league?.account.puuid, league?.account.region]);

  const timeRangeActive = Boolean(activeTimeRangeKey);
  const filteredMatches = useMemo(() => {
    return matches.filter((match) => matchBelongsToMode(match, mode) && matchPassesFilters(match, filters));
  }, [filters, matches, mode]);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleMatches = filteredMatches.slice(pageStart, pageStart + pageSize);
  const summaryMatches = visibleMatches;
  const selectedMatch = selectedGameId
    ? matches.find((match) => match.gameId === selectedGameId)
    : undefined;

  const overviewJunglePreference = useMemo(() => {
    const puuid = league?.account.puuid;
    const state = jungleAnalysisByPuuid?.[normalizePuuidKey(puuid)];
    return {
      matches: state?.matches ?? matches.slice(0, 20),
      details: state?.details ?? [],
      puuid,
      championId: selectedMatch && isJungleSummary(selectedMatch) ? selectedMatch.championId : undefined,
      playerName: league?.account.gameName,
      platformId: league?.account.sgpServerId,
      profile: state?.profile,
      loading: state?.loading,
      loaded: state?.loaded,
      error: state?.error,
      diagnostics: state?.diagnostics,
      onRequest: onRequestJungleDetails,
    };
  }, [jungleAnalysisByPuuid, league?.account.puuid, league?.account.gameName, league?.account.sgpServerId, matches, selectedMatch, onRequestJungleDetails]);

  const filtersActive = mode !== "all" || activeFilterCount > 0;
  const filterDescription = filterSummary(filters, championNames);
  const itemData = useMemo(
    () => new Map((league?.items ?? []).map((entry) => [entry.id, entry])),
    [league?.items],
  );
  const perkData = useMemo(
    () => new Map((league?.perks ?? []).map((entry) => [entry.id, entry])),
    [league?.perks],
  );
  const spellData = useMemo(
    () => new Map((league?.spells ?? []).map((entry) => [entry.id, entry])),
    [league?.spells],
  );
  const augmentData = useMemo(() => {
    const data = new Map<number, unknown>(communityDragonAugments.map((entry) => [entry.id, entry]));
    for (const entry of league?.augments ?? []) data.set(entry.id, entry);
    return data;
  }, [communityDragonAugments, league?.augments]);

  const championFilterOptions = useMemo(() => {
    const counts = new Map<number, number>();
    for (const match of matches) counts.set(match.championId, (counts.get(match.championId) ?? 0) + 1);
    return [...counts.entries()]
      .sort((left, right) => right[1] - left[1] || championName(left[0], championNames).localeCompare(championName(right[0], championNames), "zh-CN"))
      .slice(0, 80);
  }, [championNames, matches]);

  const encounters = useMemo(() => ({
    teammates: collectEncounters(summaryMatches, "allyRoster", league?.account.puuid),
    opponents: collectEncounters(summaryMatches, "enemyRoster", league?.account.puuid),
  }), [league?.account.puuid, summaryMatches]);

  const friendEntries = friendRankings?.entries ?? [];

  const searchController = useMatchHistorySearch({
    league,
    matches,
    friendEntries,
    setSection,
    setFriendChampionFilter,
    onSelectFriend,
    onCloseFriend,
    onOpenPlayer,
    onSearchPlayer,
  });

  const updateFilters = (patch: Partial<MatchHistoryFilterState>) => {
    if ("timeRange" in patch || "customStart" in patch || "customEnd" in patch) {
      requestedTimeRangeKey.current = "";
    }
    setFilters((current) => ({ ...current, ...patch }));
    setCurrentPage(1);
    pendingNextPage.current = false;
    onCloseDetail();
  };

  const clearFilters = () => {
    requestedTimeRangeKey.current = "";
    setFilters(defaultMatchFilters);
    setMode("all");
    setFilterMode("simple");
    setFilterPanelOpen(false);
    setCurrentPage(1);
    pendingNextPage.current = false;
    onCloseDetail();
  };

  const selectChampionFilter = (championId: number) => {
    setFilterMode("advanced");
    updateFilters({ championId });
    if (!timeRangeActive && hasMore && matches.length < matchHistoryMaxLoadCount) {
      void onRequestCount(matchHistoryMaxLoadCount);
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadArenaAugmentList()
      .then((entries) => {
        if (!cancelled) setCommunityDragonAugments(entries);
      })
      .catch(() => {
        if (!cancelled) setCommunityDragonAugments([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredPageCount = Math.max(1, Math.ceil(filteredMatches.length / pageSize));
  const canMoveNext = currentPage < filteredPageCount
    || (!timeRangeActive && hasMore && matches.length < matchHistoryMaxLoadCount);

  const requestHistoryForCurrentFilters = (count: number) => {
    if (!timeRangeActive) return onRequestCount(count);
    return onRequestCount(Math.max(count, matchHistoryTimedPageSize), historyLoadOptions);
  };

  const changeMode = (nextMode: MatchMode) => {
    pendingNextPage.current = false;
    setMode(nextMode);
    setCurrentPage(1);
    onCloseDetail();
    if (timeRangeActive) {
      void requestHistoryForCurrentFilters(matchHistoryTimedPageSize);
    } else if (nextMode !== "all" && matches.length < matchHistoryMaxLoadCount && hasMore) {
      void onRequestCount(matchHistoryMaxLoadCount);
    }
  };

  const changePageSize = (nextSize: number) => {
    pendingNextPage.current = false;
    onPageSizeChange(nextSize);
    setCurrentPage(1);
    onCloseDetail();
    void requestHistoryForCurrentFilters(mode === "all" ? nextSize : matchHistoryMaxLoadCount);
  };

  const movePrevious = () => {
    pendingNextPage.current = false;
    onCloseDetail();
    setCurrentPage((page) => Math.max(1, page - 1));
  };

  const moveNext = async () => {
    const nextPageStart = currentPage * pageSize;
    if (filteredMatches.length > nextPageStart) {
      setCurrentPage((page) => page + 1);
      onCloseDetail();
      return;
    }
    if (timeRangeActive || !hasMore || matches.length >= matchHistoryMaxLoadCount) return;
    pendingNextPage.current = true;
    const required = mode === "all"
      ? Math.min(matchHistoryMaxLoadCount, (currentPage + 1) * pageSize)
      : matchHistoryMaxLoadCount;
    await onRequestCount(required);
  };

  useEffect(() => {
    if (!timeRangeActive || loading) return;
    if (requestedTimeRangeKey.current === activeTimeRangeKey) return;
    requestedTimeRangeKey.current = activeTimeRangeKey;
    pendingNextPage.current = false;
    void onRequestCount(Math.max(pageSize, matchHistoryTimedPageSize), historyLoadOptions);
  }, [activeTimeRangeKey, historyLoadOptions, loading, onRequestCount, pageSize, timeRangeActive]);

  useEffect(() => {
    if (timeRangeActive || !filtersActive || loading || error || !hasMore || matches.length >= matchHistoryMaxLoadCount) return;
    const required = currentPage * pageSize;
    if (filteredMatches.length >= required) return;
    void onRequestCount(matchHistoryMaxLoadCount);
  }, [currentPage, error, filteredMatches.length, filtersActive, hasMore, loading, matches.length, onRequestCount, pageSize, timeRangeActive]);

  useEffect(() => {
    if (!pendingNextPage.current || loading) return;
    const nextPageStart = currentPage * pageSize;
    if (filteredMatches.length > nextPageStart) {
      pendingNextPage.current = false;
      setCurrentPage((page) => page + 1);
      onCloseDetail();
      return;
    }
    if (!hasMore || matches.length >= matchHistoryMaxLoadCount) {
      pendingNextPage.current = false;
    }
  }, [currentPage, filteredMatches.length, hasMore, loading, matches.length, onCloseDetail, pageSize]);

  useEffect(() => {
    if (currentPage > filteredPageCount) {
      setCurrentPage(filteredPageCount);
    }
  }, [currentPage, filteredPageCount]);

  useEffect(() => {
    if (section === "overview" && selectedGameId && !visibleMatches.some((match) => match.gameId === selectedGameId)) {
      onCloseDetail();
    }
  }, [onCloseDetail, section, selectedGameId, visibleMatches]);

  return {
    section,
    setSection,
    mode,
    filterMode,
    setFilterMode,
    filterPanelOpen,
    setFilterPanelOpen,
    filters,
    friendChampionFilter,
    setFriendChampionFilter,
    currentPage,
    championAliases,
    activeFilterCount,
    timeRangeActive,
    filteredMatches,
    pageStart,
    visibleMatches,
    summaryMatches,
    overviewJunglePreference,
    filtersActive,
    filterDescription,
    itemData,
    perkData,
    spellData,
    augmentData,
    championFilterOptions,
    encounters,
    friendEntries,
    filteredPageCount,
    canMoveNext,
    updateFilters,
    clearFilters,
    selectChampionFilter,
    changeMode,
    changePageSize,
    movePrevious,
    moveNext,
    ...searchController,
  };
}
