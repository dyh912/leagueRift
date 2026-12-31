import { useState } from "react";
import type { FriendRankingEntry, MatchRosterPlayer } from "@leaguerift/game-bridge";
import { profileFromQuickSummoner, type MatchHistoryPageProps, type MatchSection, type QuickSummoner } from "../matchHistorySupport";
import type { PlayerHistoryOpenContext } from "../playerHistoryOpenContext";
import { changeRecentSearchPlayer, readRecentSearchPlayers, recordSearchVisit } from "../player-search/recentSearchPlayers";
import { knownSearchPlatform, quickSummonerFromProfile, searchPlayerKey } from "../player-search/searchModel";
import { usePlayerSearchRequest } from "../player-search/usePlayerSearchRequest";

type SearchOptions = Pick<MatchHistoryPageProps, "league" | "selectedFriend" | "onSelectFriend" | "onCloseFriend" | "onOpenPlayer"> & {
  section: MatchSection;
  setSection: (section: MatchSection) => void;
  setFriendChampionFilter: (champion?: number) => void;
};

export function useMatchHistorySearch({
  league,
  selectedFriend,
  section,
  setSection,
  setFriendChampionFilter,
  onSelectFriend,
  onCloseFriend,
  onOpenPlayer,
}: SearchOptions) {
  const account = league?.account;
  const currentPlatform = knownSearchPlatform(account?.sgpServerId) ?? knownSearchPlatform(account?.region);
  const scope = account?.puuid ? searchPlayerKey({ id: account.puuid, platformId: currentPlatform ?? account.region }) : "";
  const request = usePlayerSearchRequest(scope, section === "search" && !selectedFriend);
  const [visits, setVisits] = useState(() => ({ scope, entries: readRecentSearchPlayers(scope) }));
  const [tabs, setTabs] = useState<{ scope: string; entries: QuickSummoner[] }>({ scope, entries: [] });
  const recent = visits.scope === scope ? visits.entries : readRecentSearchPlayers(scope);
  const playerTabs = tabs.scope === scope ? tabs.entries : [];
  const currentSummoner: QuickSummoner | undefined = account?.puuid ? {
    id: account.puuid, gameName: account.gameName, tagLine: account.tagLine, profileIconId: account.profileIconId,
    region: account.region, platformId: currentPlatform, label: "当前账号", kind: "current",
  } : undefined;
  const quickSummoners = currentSummoner ? [currentSummoner, ...playerTabs] : playerTabs;

  function rememberSummoner(summoner: QuickSummoner) {
    if (!summoner.id || summoner.kind === "current" || summoner.id === currentSummoner?.id) return;
    const key = searchPlayerKey(summoner);
    setTabs((current) => {
      const entries = current.scope === scope ? current.entries : [];
      const existing = entries.findIndex((item) => searchPlayerKey(item) === key);
      return {
        scope,
        entries: existing >= 0
          ? entries.map((item, index) => index === existing ? summoner : item)
          : [summoner, ...entries].slice(0, 20),
      };
    });
    setVisits({ scope, entries: recordSearchVisit(scope, summoner) });
  }

  function closeQuickSummoner(summoner: QuickSummoner) {
    const key = searchPlayerKey(summoner);
    setTabs({ scope, entries: playerTabs.filter((item) => searchPlayerKey(item) !== key) });
    if (selectedFriend && searchPlayerKey(selectedFriend) === key) onCloseFriend();
  }

  function openPlayer(player: MatchRosterPlayer, context?: PlayerHistoryOpenContext) {
    setFriendChampionFilter(undefined);
    rememberSummoner({
      id: player.puuid, gameName: player.gameName, tagLine: player.tagLine, profileIconId: player.profileIconId,
      label: "对局玩家", kind: "player", player, platformId: player.platformId, region: player.region,
    });
    setSection("search");
    void onOpenPlayer(player, context);
  }

  function openSearchResult(profile: FriendRankingEntry, background = false) {
    rememberSummoner(quickSummonerFromProfile(profile));
    if (background) return;
    setFriendChampionFilter(undefined);
    setSection("search");
    onSelectFriend(profile);
  }

  function openQuickSummoner(summoner: QuickSummoner) {
    if (summoner.kind === "current") {
      setFriendChampionFilter(undefined);
      onCloseFriend();
      setSection("overview");
    } else if (summoner.player) {
      openPlayer(summoner.player);
    } else {
      openSearchResult(summoner.friend ?? profileFromQuickSummoner(summoner));
    }
  }

  return {
    search: request,
    currentPlatform,
    searchScope: scope,
    recentSearchPlayers: recent,
    quickSummoners,
    rememberSummoner,
    closeQuickSummoner,
    openPlayer,
    openQuickSummoner,
    openSearchResult,
    changeRecentSearchPlayer: (key: string, action: "pin" | "remove") => {
      setVisits({ scope, entries: changeRecentSearchPlayer(scope, key, action) });
    },
  };
}
