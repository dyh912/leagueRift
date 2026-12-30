import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import type {
  FriendRankingEntry,
  LeagueSnapshot,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  clearStoredRecentSummoners,
  friendStatusLabel,
  normalizeSearchQuery,
  profileFromQuickSummoner,
  profileFromRosterPlayer,
  profileMatchesSearch,
  searchRegions,
  type MatchSection,
  type QuickSummoner,
} from "../matchHistorySupport";
import type { PlayerHistoryOpenContext, PlayerHistoryOpener } from "../playerHistoryOpenContext";

// 战绩页快捷召唤师标签、跨区搜索与玩家跳转状态 Hook。
export function useMatchHistorySearch({
  league,
  matches,
  friendEntries,
  setSection,
  setFriendChampionFilter,
  onSelectFriend,
  onCloseFriend,
  onOpenPlayer,
  onSearchPlayer,
}: {
  league?: LeagueSnapshot;
  matches: RecentMatch[];
  friendEntries: FriendRankingEntry[];
  setSection: Dispatch<SetStateAction<MatchSection>>;
  setFriendChampionFilter: Dispatch<SetStateAction<number | undefined>>;
  onSelectFriend: (friend: FriendRankingEntry) => void;
  onCloseFriend: () => void;
  onOpenPlayer: PlayerHistoryOpener;
  onSearchPlayer: (query: string, region?: string) => Promise<FriendRankingEntry>;
}) {
  const [recentSummoners, setRecentSummoners] = useState<QuickSummoner[]>([]);
  const [searchRegion, setSearchRegion] = useState(searchRegions[0]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchResults, setSearchResults] = useState<FriendRankingEntry[]>([]);

  useEffect(() => clearStoredRecentSummoners(), []);

  const rememberSummoner = (summoner: QuickSummoner) => {
    if (!summoner.id || summoner.kind === "current") return;
    setRecentSummoners((current) => {
      const existingIndex = current.findIndex((item) => item.id === summoner.id);
      if (existingIndex >= 0) {
        return current.map((item, index) => index === existingIndex ? { ...item, ...summoner } : item);
      }
      return [...current, summoner].slice(0, 8);
    });
  };

  const removeRecentSummoner = (id: string) => {
    setRecentSummoners((current) => current.filter((summoner) => summoner.id !== id));
  };

  const currentSummoner = useMemo<QuickSummoner | undefined>(() => {
    const account = league?.account;
    if (!account?.puuid || !account.gameName) return undefined;
    return {
      id: account.puuid,
      gameName: account.gameName,
      tagLine: account.tagLine,
      profileIconId: account.profileIconId,
      region: account.region,
      platformId: account.sgpServerId,
      label: "当前账号",
      kind: "current",
    };
  }, [league?.account]);

  const quickSummoners = useMemo(() => {
    const recent = recentSummoners.map((summoner) => {
      const liveFriend = friendEntries.find((friend) => friend.id === summoner.id);
      return liveFriend
        ? {
          ...summoner,
          gameName: liveFriend.gameName,
          tagLine: liveFriend.tagLine,
          profileIconId: liveFriend.profileIconId,
          region: liveFriend.region,
          platformId: liveFriend.platformId,
          label: friendStatusLabel(liveFriend),
          availability: liveFriend.availability,
          gameStatus: liveFriend.gameStatus,
          kind: "friend" as const,
          friend: liveFriend,
        }
        : summoner;
    });
    if (!currentSummoner) return recent;
    return [currentSummoner, ...recent.filter((summoner) => summoner.id !== currentSummoner.id)];
  }, [currentSummoner, friendEntries, recentSummoners]);

  const localSearchResults = (rawQuery: string) => {
    const normalizedQuery = normalizeSearchQuery(rawQuery);
    const profiles = new Map<string, FriendRankingEntry>();
    const add = (profile?: FriendRankingEntry) => {
      if (!profile?.id || profiles.has(profile.id)) return;
      if (!profileMatchesSearch(normalizedQuery, profile)) return;
      profiles.set(profile.id, profile);
    };
    if (league?.account) {
      add({
        id: league.account.puuid,
        gameName: league.account.gameName,
        tagLine: league.account.tagLine,
        profileIconId: league.account.profileIconId,
        region: league.account.region,
        platformId: league.account.sgpServerId,
        availability: "chat",
        gameStatus: "当前账号",
        isCurrentUser: true,
        privacy: "UNKNOWN",
        privacySource: null,
        ranked: league.ranked,
      });
    }
    friendEntries.forEach(add);
    quickSummoners.forEach((summoner) => add(summoner.friend ?? profileFromQuickSummoner(summoner)));
    for (const match of matches) {
      for (const player of [...(match.allyRoster ?? []), ...(match.enemyRoster ?? [])]) {
        add(profileFromRosterPlayer(
          player,
          player.puuid === league?.account.puuid,
        ));
      }
    }
    return [...profiles.values()].slice(0, 8);
  };

  const openPlayer = (player: MatchRosterPlayer, context?: PlayerHistoryOpenContext) => {
    // 名册条目标识的是玩家，而非按英雄筛选的查询；
    // 若把对局英雄带入该状态，会导致点击“近期队友”时误打开单英雄筛选战绩，
    // 而不是该玩家的完整历史战绩。
    setFriendChampionFilter(undefined);
    rememberSummoner({
      id: player.puuid,
      gameName: player.gameName,
      tagLine: player.tagLine,
      profileIconId: player.profileIconId,
      label: "对局玩家",
      kind: "player",
      player,
      platformId: player.platformId,
      region: player.region,
    });
    // 应用级玩家打开器负责管理轻量选中态，并可从当前对局摘要预填数据；
    // 此处不要重复触发选中，否则会与父级打开器产生竞态，
    // 导致同一份战绩请求被重复发起两次。
    setSection("search");
    void onOpenPlayer(player, context);
  };

  const openQuickSummoner = (summoner: QuickSummoner) => {
    if (summoner.kind === "current") {
      setFriendChampionFilter(undefined);
      onCloseFriend();
      setSection("overview");
      return;
    }
    if (summoner.player) {
      openPlayer(summoner.player);
      return;
    }
    rememberSummoner(summoner);
    setSection("search");
    setFriendChampionFilter(undefined);
    onSelectFriend(summoner.friend ?? profileFromQuickSummoner(summoner));
  };

  const openSearchResult = (profile: FriendRankingEntry) => {
    setFriendChampionFilter(undefined);
    rememberSummoner({
      id: profile.id,
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      profileIconId: profile.profileIconId,
      region: profile.region,
      platformId: profile.platformId,
      label: friendStatusLabel(profile),
      availability: profile.availability,
      gameStatus: profile.gameStatus,
      kind: "friend",
      friend: profile,
    });
    setSection("search");
    onSelectFriend(profile);
  };

  const submitSearch = async () => {
    const query = normalizeSearchQuery(searchQuery);
    if (!query || searching) return;
    const localResults = localSearchResults(query);
    if (localResults.length) {
      setSearchError("");
      setSearchResults(localResults);
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      const profile = await onSearchPlayer(query, searchRegion);
      setSearchResults([profile]);
    } catch (searchFailure) {
      const fallbackResults = localSearchResults(query);
      if (fallbackResults.length) {
        setSearchResults(fallbackResults);
        setSearchError("");
      } else {
        setSearchResults([]);
        setSearchError(searchFailure instanceof Error ? searchFailure.message : String(searchFailure));
      }
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    let wasHidden = document.hidden;
    const resetFriendPaneOnReturn = () => {
      if (!wasHidden || document.hidden) {
        wasHidden = document.hidden;
        return;
      }
      clearStoredRecentSummoners();
      setRecentSummoners([]);
      onCloseFriend();
      setSection("overview");
      wasHidden = false;
    };
    document.addEventListener("visibilitychange", resetFriendPaneOnReturn);
    return () => document.removeEventListener("visibilitychange", resetFriendPaneOnReturn);
  }, [onCloseFriend, setSection]);

  return {
    searchRegion,
    setSearchRegion,
    searchQuery,
    setSearchQuery,
    searching,
    searchError,
    setSearchError,
    searchResults,
    setSearchResults,
    quickSummoners,
    rememberSummoner,
    removeRecentSummoner,
    openPlayer,
    openQuickSummoner,
    openSearchResult,
    submitSearch,
  };
}
