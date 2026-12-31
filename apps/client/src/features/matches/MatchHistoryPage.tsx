import { PlayerHistoryHeader } from "./history-page/PlayerHistoryHeader";
import { lazy, Suspense, useEffect, useEffectEvent } from "react";
import { EmptyState, PageContainer, Tabs } from "../../ui/primitives";
import { FriendDetailPanel } from "./FriendDetailPanel";
import { FriendRankingPanel } from "./FriendRankingPanel";
import { useMatchHistoryController } from "./history-page/useMatchHistoryController";
import { LiveMatchList, MatchListSkeleton } from "./LiveMatchList";
import { MatchFilterPopover } from "./MatchFilterPopover";
import {
  matchHistoryMaxLoadCount,
  matchHistoryPageSizeOptions,
} from "./matchHistoryLoadPolicy";
import { MatchHistoryPresentation } from "./MatchHistoryPresentation";
import { MatchHistorySidebarControls } from "./MatchHistorySidebarControls";
import {
  friendStatusLabel,
  QuickSummonerButton,
  type MatchHistoryPageProps,
  type MatchSection,
} from "./matchHistorySupport";
import { searchPlayerKey } from "./player-search/searchModel";
import { startUpdateAwareInterval } from "../update/updateBackgroundTasks";
import { MatchOverviewSidebar } from "./MatchOverviewSidebar";
import "./MatchHistoryPage.css";

const MatchDetailPanel = lazy(() => import("./MatchDetailPanel").then((module) => ({ default: module.MatchDetailPanel })));
const SummonerSearchWorkspace = lazy(() => import("./player-search/SummonerSearchWorkspace").then((module) => ({ default: module.SummonerSearchWorkspace })));
const WeGameSearchPreview = lazy(() => import("./player-search/SummonerSearchWorkspace").then((module) => ({ default: module.WeGameSearchPreview })));

export function MatchHistoryPage(props: MatchHistoryPageProps) {
  return <MatchHistoryWorkspace {...props}/>;
}

function MatchHistoryWorkspace(props: MatchHistoryPageProps) {
  const {
    onAnalyze,
    matches,
    championNames,
    pageSize,
    loading,
    error,
    onOpen,
    onRetry,
    selectedGameId,
    detail,
    detailLoading,
    detailError,
    onCloseDetail,
    jungleAnalysisByPuuid,
    onRequestJungleDetails,
    friendRankings,
    friendRankingsLoading,
    friendRankingsError,
    onRefreshFriendRankings,
    selectedFriend,
    playerHistoryOpenContext,
    friendMatches,
    friendMatchesLoading,
    friendMatchesError,
    friendMatchesHasMore,
    onRequestFriendJungleDetails,
    onSelectFriend,
    onCloseFriend,
    onLoadMoreFriendMatches,
    encounterPage,
    encounterLoading,
    encounterError,
    onEncounterPageChange,
    league,
  } = props;

  const controller = useMatchHistoryController(props);
  const showFriendRankings = controller.section === "friends" && !selectedFriend;
  const refreshFriendRankings = useEffectEvent(() => onRefreshFriendRankings(false));
  useEffect(() => {
    if (!showFriendRankings) return;
    refreshFriendRankings();
    return startUpdateAwareInterval("friend-rankings", () => refreshFriendRankings(), 60_000);
  }, [showFriendRankings]);

  const friendDetailPanel = selectedFriend
    ? <FriendDetailPanel
        key={searchPlayerKey(selectedFriend)}
        onAnalyze={onAnalyze}
        friend={selectedFriend}
        matches={friendMatches}
        playerHistoryOpenContext={playerHistoryOpenContext}
        initialChampionId={playerHistoryOpenContext?.championId ?? controller.friendChampionFilter}
        initialPosition={playerHistoryOpenContext?.position}
        loading={friendMatchesLoading}
        error={friendMatchesError}
        hasMore={friendMatchesHasMore}
        backLabel={controller.section === "search" ? "返回搜索玩家" : undefined}
        sgpServerId={league?.account.sgpServerId}
        onBack={() => {
          controller.setFriendChampionFilter(undefined);
          onCloseFriend();
        }}
        onLoadMore={onLoadMoreFriendMatches}
        onOpenMatch={onOpen}
        selectedGameId={selectedGameId}
        detail={detail}
        detailLoading={detailLoading}
        detailError={detailError}
        onCloseDetail={onCloseDetail}
        championNames={championNames}
        championAliases={controller.championAliases}
        items={controller.itemData}
        perks={controller.perkData}
        spells={controller.spellData}
        augments={controller.augmentData}
        jungleAnalysisByPuuid={jungleAnalysisByPuuid}
        onRequestJungleDetails={onRequestFriendJungleDetails}
        encounterPage={encounterPage}
        encounterLoading={encounterLoading}
        encounterError={encounterError}
        onEncounterPageChange={onEncounterPageChange}
        onOpenEncounterMatch={onOpen}
        onOpenPlayer={controller.openPlayer}
      />
    : null;

  return <section className="page active feature-page match-history-page ui-match-history-page">
    <PageContainer className="match-page-shell">
      <div className="match-page-content">
        <div className="match-history-top">
          {controller.quickSummoners.length > 0 && <div className="summoner-browser-bar">
            <div className="summoner-tabs" aria-label="快速浏览召唤师">
              {controller.quickSummoners.map((summoner) => <QuickSummonerButton
                summoner={summoner}
                active={summoner.kind === "current"
                  ? !selectedFriend && controller.section === "overview"
                  : Boolean(selectedFriend && searchPlayerKey(selectedFriend) === searchPlayerKey(summoner))}
                onClick={() => controller.openQuickSummoner(summoner)}
                onClose={() => controller.closeQuickSummoner(summoner)}
                key={searchPlayerKey(summoner)}
              />)}
            </div>
          </div>}

          <Tabs
            className="match-page-top-tabs"
            variant="underline"
            value={controller.section}
            onChange={(value) => {
              controller.setFriendChampionFilter(undefined);
              onCloseFriend();
              controller.setSection(value as MatchSection);
            }}
            items={[
              { value: "overview", label: "战绩总览" },
              { value: "friends", label: "好友排行" },
              { value: "search", label: "搜索玩家" },
            ]}
          />
        </div>

        {controller.section === "overview" && league?.account.puuid && <PlayerHistoryHeader
          key={league.account.puuid}
          profile={{
            id: league.account.puuid,
            gameName: league.account.gameName,
            tagLine: league.account.tagLine,
            profileIconId: league.account.profileIconId,
            platformId: league.account.sgpServerId,
            region: league.account.region,
            isCurrentUser: true,
            ranked: league.ranked,
            championMastery: league.championMastery,
          }}
          matches={matches}
          championFilter={controller.filters.championId}
          championNames={championNames}
        />}

        {controller.section === "overview" && <div className="match-overview-layout match-page-main">
          <MatchOverviewSidebar
            controls={<MatchHistorySidebarControls
              mode={controller.mode}
              matches={matches}
              pageSize={pageSize}
              pageSizeOptions={matchHistoryPageSizeOptions}
              currentPage={controller.currentPage}
              loading={loading}
              canMoveNext={controller.canMoveNext && (controller.timeRangeActive || controller.pageStart + pageSize < matchHistoryMaxLoadCount || controller.currentPage < controller.filteredPageCount)}
              filtersActive={controller.filtersActive}
              activeFilterCount={controller.activeFilterCount}
              filterPanelOpen={controller.filterPanelOpen}
              filterDescription={controller.filterDescription}
              onModeChange={controller.changeMode}
              onPageSizeChange={controller.changePageSize}
              onPreviousPage={controller.movePrevious}
              onNextPage={() => void controller.moveNext()}
              onToggleFilterPanel={() => controller.setFilterPanelOpen((current) => !current)}
              onClearFilters={controller.clearFilters}
              filterPanel={<MatchFilterPopover
                filters={controller.filters}
                filterMode={controller.filterMode}
                filtersActive={controller.filtersActive}
                championFilterOptions={controller.championFilterOptions}
                championNames={championNames}
                loading={loading}
                visibleCount={controller.visibleMatches.length}
                filteredCount={controller.filteredMatches.length}
                totalCount={matches.length}
                onFilterModeChange={controller.setFilterMode}
                onUpdateFilters={controller.updateFilters}
                onClearFilters={controller.clearFilters}
              />}
            />}
            matches={controller.summaryMatches}
            assets={league?.assets}
            championMastery={league?.championMastery}
            accountPuuid={league?.account.puuid}
            recentMatches={controller.filteredMatches}
            championNames={championNames}
            championAliases={controller.championAliases}
            selectedChampionId={controller.filters.championId}
            junglePreference={controller.overviewJunglePreference}
            onSelectChampion={controller.selectChampionFilter}
            onOpenPlayer={controller.openPlayer}
          />

          <MatchHistoryPresentation className="match-feed">
            {error && <div className="match-history-load-error" role="status">
              <span>战绩加载失败：{error}</span>
              <button type="button" onClick={onRetry}>重试</button>
            </div>}
            {controller.visibleMatches.length
              ? <LiveMatchList
                matches={controller.visibleMatches}
                rosterHistory={controller.filteredMatches}
                championNames={championNames}
                expanded
                onOpen={onOpen}
                expandedGameId={selectedGameId}
                onOpenPlayer={controller.openPlayer}
                highlightPuuid={league?.account.puuid}
                items={controller.itemData}
                perks={controller.perkData}
                spells={controller.spellData}
                augments={controller.augmentData}
                renderExpanded={() => <Suspense fallback={<div className="match-detail-inline"><section className="match-detail-panel inline"><div className="empty-state">正在加载单局分析...</div></section></div>}>
                  <MatchDetailPanel
                    onAnalyze={onAnalyze}
                    key={selectedGameId}
                    detail={detail}
                    loading={detailLoading}
                    error={detailError}
                    championNames={championNames}
                    augments={controller.augmentData}
                    spells={controller.spellData}
                    onClose={onCloseDetail}
                    onOpenPlayer={controller.openPlayer}
                    inline
                    focusPuuid={league?.account.puuid}
                    jungleAnalysisByPuuid={jungleAnalysisByPuuid}
                    onRequestJungleDetails={onRequestJungleDetails}
                  />
                </Suspense>}
              />
              : loading
                ? <MatchListSkeleton/>
                : error
                  ? null
                  : <EmptyState title={matches.length ? "当前模式暂无对局" : "暂无战绩"} description={matches.length ? "可切换其它模式查看" : "请确认英雄联盟客户端已经登录"}/>}
          </MatchHistoryPresentation>
        </div>}

        {controller.section === "search" && <Suspense fallback={<EmptyState title="正在加载玩家搜索"/>}>
          {selectedFriend
            ? selectedFriend.matchHistoryAvailable === false
              ? <WeGameSearchPreview profile={selectedFriend} onBack={onCloseFriend}/>
              : <div className="summoner-player-detail">{friendDetailPanel}</div>
            : <SummonerSearchWorkspace
                scope={controller.searchScope}
                currentPlatform={controller.currentPlatform}
                currentRegion={league?.account.region}
                search={controller.search}
                recent={controller.recentSearchPlayers}
                onOpenResult={controller.openSearchResult}
                onChangeRecent={controller.changeRecentSearchPlayer}
              />}
        </Suspense>}

        {controller.section === "friends" && (selectedFriend
          ? friendDetailPanel
          : <FriendRankingPanel
              rankings={friendRankings}
              loading={friendRankingsLoading}
              error={friendRankingsError}
              onRefresh={() => onRefreshFriendRankings(true)}
              onSelect={(friend) => {
                controller.rememberSummoner({
                  id: friend.id,
                  gameName: friend.gameName,
                  tagLine: friend.tagLine,
                  profileIconId: friend.profileIconId,
                   region: friend.region,
                   platformId: friend.platformId,
                  label: friendStatusLabel(friend),
                  availability: friend.availability,
                  gameStatus: friend.gameStatus,
                  kind: "friend",
                  friend,
                });
                controller.setFriendChampionFilter(undefined);
                onSelectFriend(friend);
              }}
            />)}
      </div>
    </PageContainer>
  </section>;
}
