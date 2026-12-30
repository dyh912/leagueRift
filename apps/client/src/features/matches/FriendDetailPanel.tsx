import { HeroRankingCard } from "../hero-ranking/HeroRankingCard";
import "../hero-ranking/heroRanking.css";
import type { OngoingAnalysisDraft } from "../ongoing/analysisDraft";
import { PlayerJunglePreferenceCard } from "./PlayerJunglePreferenceCard";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type {
  EncounterPage,
  FriendRankingEntry,
  GameDataMetadata,
  HeroRankingResult,
  MatchCoreDetail,
  MatchDetail,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import { getHeroRankings } from "../../bridge";
import {
  championName,
  profileIcon,
  hasPositiveAugmentIds,
  queueCategory,
  queueRanked,
  rankedEmblem,
  rankedTierName,
} from "../../game-data";
import { LiveMatchList, MatchListSkeleton } from "./LiveMatchList";
import { CopyRiotIdButton } from "./CopyRiotIdButton";
import type { JungleAnalysisByPuuid } from "./jungleAnalysisService";
import {
  PlayerAssetsSummary,
  PlayerChampionMasteryCard,
} from "./PlayerCollectionCards";
import { CareerPrivacyNotice } from "./CareerPrivacy";
import { careerPrivacyStateFromProfile, loadCareerProfile } from "./careerPrivacyState";
import { usePlayerAssets } from "./playerAssetsState";
import { resolvePlayerAssetServerId } from "./playerAssetPlatform";
import { MatchOverviewSummary } from "./MatchOverviewSummary";
import { UiSelect } from "../../ui/UiSelect";
import { EncounteredGames } from "../encounters/EncounteredGames";
import { buildHeroRankingCandidateIds } from "../hero-ranking/heroRankingCandidates";
import { PlayerLiveGameCard } from "../player-live/PlayerLiveGameCard";
import { isLikelyPuuid } from "../player-live/usePlayerLiveGame";
import { filterPlayerHistoryMatches, type PlayerHistoryOpenContext, type PlayerHistoryOpener } from "./playerHistoryOpenContext";
import { PlayerHistoryPositionFilter } from "./PlayerHistoryPositionFilter";

function FriendProfileIcon({ profileIconId }: { profileIconId?: number }) {
  const hasProfileIcon = Number.isSafeInteger(profileIconId) && (profileIconId ?? 0) > 0;
  const source = profileIcon(hasProfileIcon ? profileIconId! : 1);
  const fallback = profileIcon(1);
  return <img
    src={source}
    loading="lazy"
    decoding="async"
    alt=""
    onError={(event) => {
      const image = event.currentTarget;
      if (image.dataset.fallbackApplied === "true" || image.src === fallback) {
        image.style.visibility = "hidden";
        return;
      }
      image.dataset.fallbackApplied = "true";
      image.src = fallback;
    }}
  />;
}

const MatchDetailPanel = lazy(() => import("./MatchDetailPanel").then((module) => ({ default: module.MatchDetailPanel })));

type JungleRequest = import("./jungleAnalysisRuntime").JungleRequest;

function rank(friend: FriendRankingEntry, queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR") {
  return friend.ranked.find((entry) => entry.queue === queue && entry.tier !== "NA");
}

function mergeMatchDetails(details: MatchDetail[], selected?: MatchCoreDetail | MatchDetail): MatchDetail[] {
  if (!selected?.gameId || !("timeline" in selected)) return details;
  return [selected, ...details.filter((detail) => detail.gameId !== selected.gameId)];
}

function isHextechAramMatch(match: RecentMatch): boolean {
  return match.queueId === 2400
    || ((match.mapId === 12 || match.gameMode.toUpperCase() === "ARAM") && hasPositiveAugmentIds(match.augmentIds));
}

function RankCard({
  friend,
  queue,
  label,
}: {
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  friend: FriendRankingEntry;
  queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";
  label: string;
}) {
  const entry = rank(friend, queue);
  const hasLosses = entry?.losses != null;
  const games = hasLosses ? entry.wins + entry.losses! : 0;
  const winRate = games ? Math.round(entry!.wins / games * 100) : null;
  const record = entry
    ? hasLosses
      ? `${entry.wins} 胜 ${entry.losses} 负 · ${winRate}%`
      : `${entry.wins} 胜 · 负场数据暂不可用`
    : "";
  return <article className="friend-detail-rank">
    {rankedEmblem(entry?.tier) ? <img src={rankedEmblem(entry?.tier)} loading="lazy" decoding="async" alt=""/> : <i/>}
    <div><span>{label}</span><strong>{entry ? `${rankedTierName(entry.tier)}${entry.division && entry.division !== "NA" ? ` ${entry.division}` : ""}` : "未定级"}</strong><small>{entry ? `${entry.leaguePoints} LP · ${record}` : "暂无本赛季排位数据"}</small></div>
  </article>;
}

export function FriendDetailPanel({
  onAnalyze,
  friend,
  matches,
  playerHistoryOpenContext,
  initialChampionId,
  initialPosition,
  loading,
  error,
  hasMore,
  onBack,
  onLoadMore,
  onOpenMatch,
  selectedGameId,
  detail,
  detailLoading,
  detailError,
  onCloseDetail,
  jungleAnalysisByPuuid,
  onRequestJungleDetails,
  championNames,
  championAliases,
  items,
  perks,
  spells,
  augments,
  onOpenPlayer,
  encounterPage,
  encounterLoading,
  encounterError,
  onEncounterPageChange,
  onOpenEncounterMatch,
  backLabel,
  sgpServerId,
}: {
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  friend: FriendRankingEntry;
  matches: RecentMatch[];
  playerHistoryOpenContext?: PlayerHistoryOpenContext;
  initialChampionId?: number;
  initialPosition?: string;
  loading: boolean;
  error?: string;
  hasMore: boolean;
  onBack: () => void;
  onLoadMore: () => void;
  onOpenMatch: (gameId: string) => void;
  selectedGameId?: string;
  detail?: MatchCoreDetail | MatchDetail;
  detailLoading: boolean;
  detailError?: string;
  onCloseDetail: () => void;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleDetails?: (request?: JungleRequest) => void;
  championNames?: ReadonlyMap<number, string>;
  championAliases?: ReadonlyMap<number, string>;
  items: ReadonlyMap<number, GameDataMetadata>;
  perks: ReadonlyMap<number, GameDataMetadata>;
  spells: ReadonlyMap<number, GameDataMetadata>;
  augments: ReadonlyMap<number, unknown>;
  onOpenPlayer: PlayerHistoryOpener;
  encounterPage?: EncounterPage;
  encounterLoading?: boolean;
  encounterError?: string;
  onEncounterPageChange?: (page: number) => void;
  onOpenEncounterMatch?: (gameId: string) => void;
  backLabel?: string;
  sgpServerId?: string;
}) {
  const [mode, setMode] = useState<"all" | "ranked" | "solo" | "flex" | "aram" | "hextech-aram" | "arena" | "urf" | "one-for-all" | "ultimate-spellbook" | "nexus-blitz" | "swarm">("all");
  const [championFilter, setChampionFilter] = useState<number | undefined>(initialChampionId);
  const [positionFilter, setPositionFilter] = useState<string | undefined>(initialPosition);
  const [expandedFriendGameId, setExpandedFriendGameId] = useState<string>();
  const [profileExtra, setProfileExtra] = useState<FriendRankingEntry>();
  const [profileExtraLoading, setProfileExtraLoading] = useState(false);
  const [heroRankingExpanded, setHeroRankingExpanded] = useState(false);
  const [heroRanking, setHeroRanking] = useState<HeroRankingResult[]>([]);
  const [heroRankingLoading, setHeroRankingLoading] = useState(false);
  const [careerPrivacy, setCareerPrivacy] = useState(() => careerPrivacyStateFromProfile(friend));
  useEffect(() => {
    setHeroRankingExpanded(false);
    setHeroRanking([]);
    setMode("all");
    setChampionFilter(initialChampionId);
    setPositionFilter(initialPosition);
  }, [friend.id, initialChampionId, initialPosition, playerHistoryOpenContext]);
  useEffect(() => {
    setExpandedFriendGameId(undefined);
  }, [friend.id]);
  useEffect(() => {
    if (!selectedGameId) setExpandedFriendGameId(undefined);
  }, [selectedGameId]);
  useEffect(() => {
    setProfileExtra(undefined);
    setCareerPrivacy(careerPrivacyStateFromProfile(friend));
    let cancelled = false;
    setProfileExtraLoading(true);
    setCareerPrivacy((current) => ({ ...current, loading: true, error: null }));
    loadCareerProfile(friend)
      .then(({ profile, state }) => {
        if (cancelled || profile.id !== friend.id) return;
        setProfileExtra(profile);
        setCareerPrivacy(state);
      })
      .catch((error) => {
        if (cancelled) return;
        setCareerPrivacy((current) => ({
          ...current,
          loading: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      })
      .finally(() => {
        if (!cancelled) setProfileExtraLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [friend]);
  const enrichedFriend = useMemo<FriendRankingEntry>(() => {
    if (!profileExtra || profileExtra.id !== friend.id) return friend;
    return {
      ...friend,
      tagLine: profileExtra.tagLine ?? friend.tagLine,
      profileIconId: profileExtra.profileIconId ?? friend.profileIconId,
      region: profileExtra.region ?? friend.region,
      // 选中的玩家资料拥有其自身的大区归属；资料刷新经由当前本机客户端执行，
      // 绝不能用本机客户端自身的平台 ID 去覆盖跨大区搜索结果。
      // 保持原有大区与平台标识不变。
      platformId: friend.platformId ?? profileExtra.platformId,
      ranked: profileExtra.ranked.length ? profileExtra.ranked : friend.ranked,
      assets: profileExtra.assets ?? friend.assets,
      championMastery: profileExtra.championMastery ?? friend.championMastery,
      heroRankingCandidates: profileExtra.heroRankingCandidates ?? friend.heroRankingCandidates,
    };
  }, [friend, profileExtra]);
  const playerAssets = usePlayerAssets(
    enrichedFriend.id,
    resolvePlayerAssetServerId(enrichedFriend),
  );
  const modeMatches = useMemo(() => matches.filter((match) => mode === "all"
    || (mode === "ranked" && queueRanked(match))
    || (mode === "solo" && match.queueId === 420)
    || (mode === "flex" && match.queueId === 440)
    || (mode === "aram" && (queueCategory(match) === "aram" || match.queueId === 450) && !isHextechAramMatch(match))
    || (mode === "hextech-aram" && isHextechAramMatch(match))
    || (mode === "arena" && ([1700, 1710].includes(match.queueId) || match.mapId === 30 || match.gameMode.toUpperCase() === "CHERRY"))
    || (mode === "urf" && ([900, 1010, 1900].includes(match.queueId) || ["URF", "ARURF"].includes(match.gameMode.toUpperCase())))
    || (mode === "one-for-all" && (match.queueId === 1020 || match.gameMode.toUpperCase() === "ONEFORALL"))
    || (mode === "ultimate-spellbook" && (match.queueId === 1400 || match.gameMode.toUpperCase() === "ULTBOOK"))
    || (mode === "nexus-blitz" && (match.queueId === 1300 || match.mapId === 21 || match.gameMode.toUpperCase() === "NEXUSBLITZ"))
    || (mode === "swarm" && ([1810, 1820, 1830, 1840].includes(match.queueId) || match.gameMode.toUpperCase() === "STRAWBERRY"))
  ), [matches, mode]);
  const visibleMatches = useMemo(() => filterPlayerHistoryMatches(modeMatches, { championId: championFilter, position: positionFilter }), [championFilter, positionFilter, modeMatches]);
  const heroRankingChampionIds = useMemo(
    () => buildHeroRankingCandidateIds(
      matches.slice(0, 20).map((match) => match.championId),
      enrichedFriend.championMastery?.topChampions.slice(0, 8).map((entry) => entry.championId),
      { currentChampionId: championFilter },
    ),
    [championFilter, enrichedFriend.championMastery, matches],
  );
  useEffect(() => {
    if (!heroRankingExpanded) return;
    if (!heroRankingChampionIds.length) {
      setHeroRanking([]);
      setHeroRankingLoading(false);
      return;
    }
    let cancelled = false;
    setHeroRanking([]);
    setHeroRankingLoading(true);
    void getHeroRankings({
      gameName: enrichedFriend.gameName,
      tagLine: enrichedFriend.tagLine,
      championIds: heroRankingChampionIds,
      region: enrichedFriend.region,
      platformId: enrichedFriend.platformId,
    }).then((result) => {
      if (!cancelled) setHeroRanking(result);
    }).catch(() => {
      if (!cancelled) setHeroRanking([{ status: "unavailable", source: "wegame", championId: heroRankingChampionIds[0], placements: [], reason: "upstream" }]);
    }).finally(() => {
      if (!cancelled) setHeroRankingLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [heroRankingExpanded, enrichedFriend.gameName, enrichedFriend.platformId, enrichedFriend.region, enrichedFriend.tagLine, heroRankingChampionIds]);
  const openFriendMatch = (gameId: string) => {
    setExpandedFriendGameId((current) => current === gameId ? undefined : gameId);
    onOpenMatch(gameId);
  };
  const closeFriendMatchDetail = () => {
    setExpandedFriendGameId(undefined);
    onCloseDetail();
  };

  return <div className="friend-detail-page">
    <button type="button" className="friend-detail-back" onClick={onBack}>{backLabel ?? "‹ 返回好友排行榜"}</button>
    <section className="friend-detail-hero">
      <div className="friend-detail-identity">
        <FriendProfileIcon key={`${enrichedFriend.id}:${enrichedFriend.profileIconId ?? "default"}`} profileIconId={enrichedFriend.profileIconId}/>
        <div><span>{enrichedFriend.isCurrentUser ? "当前账号" : enrichedFriend.gameStatus || "League 好友"}</span><h2>{enrichedFriend.gameName}<CopyRiotIdButton gameName={enrichedFriend.gameName} tagLine={enrichedFriend.tagLine}/></h2><p>{enrichedFriend.tagLine ? `#${enrichedFriend.tagLine}` : "国服召唤师"}</p></div>
      </div>
      <HeroRankingCard results={heroRanking} loading={heroRankingLoading} championNames={championNames} expanded={heroRankingExpanded} onToggle={() => setHeroRankingExpanded((value) => !value)}/>
      <RankCard friend={enrichedFriend} queue="RANKED_SOLO_5x5" label="单双排"/>
      <RankCard friend={enrichedFriend} queue="RANKED_FLEX_SR" label="灵活排位"/>
    </section>
    {isLikelyPuuid(enrichedFriend.id) && <PlayerLiveGameCard
      puuid={enrichedFriend.id}
      platformId={enrichedFriend.platformId ?? sgpServerId}
      championNames={championNames}
      onOpenPlayer={onOpenPlayer}
    />}
    <CareerPrivacyNotice state={careerPrivacy}/>

    <div className="match-overview-layout friend-history-layout">
      <aside className="match-history-sidebar">
        <section className="match-side-card match-filter-card">
          <label className="match-mode-select">
            <span>对局模式</span>
            <UiSelect
              value={mode}
              ariaLabel="对局模式"
              options={[
                { value: "all", label: "所有模式" },
                { value: "ranked", label: "全部排位" },
                { value: "solo", label: "单双排" },
                { value: "flex", label: "灵活排位" },
                { value: "aram", label: "极地大乱斗" },
                { value: "hextech-aram", label: "海克斯大乱斗" },
                { value: "arena", label: "斗魂竞技场" },
                { value: "urf", label: "无限火力" },
                { value: "one-for-all", label: "克隆大作战" },
                { value: "ultimate-spellbook", label: "终极魔典" },
                { value: "nexus-blitz", label: "极限闪击" },
                { value: "swarm", label: "无尽狂潮" },
              ]}
              onChange={(value) => setMode(value as typeof mode)}
            />
          </label>
          <PlayerHistoryPositionFilter value={positionFilter} onChange={setPositionFilter}/>
          <span className="match-load-state">当前模式 {visibleMatches.length} / 已读取 {matches.length} 场</span>
          {championFilter && <div className="friend-champion-filter">
            <span>同英雄筛选：{championName(championFilter, championNames)}</span>
            <button type="button" onClick={() => setChampionFilter(undefined)}>清除</button>
          </div>}
        </section>
        <MatchOverviewSummary
          matches={visibleMatches}
          championNames={championNames}
          selectedChampionId={championFilter}
          onSelectChampion={setChampionFilter}
        />
        <PlayerJunglePreferenceCard puuid={friend.id} platformId={friend.platformId ?? sgpServerId} region={friend.region}
          championId={championFilter} playerName={friend.gameName} championNames={championNames}
          state={jungleAnalysisByPuuid?.[friend.id.trim().toLowerCase()]} matches={matches} onRequest={onRequestJungleDetails}/>
        <PlayerChampionMasteryCard
          mastery={enrichedFriend.championMastery}
          puuid={enrichedFriend.id}
          championNames={championNames}
          championAliases={championAliases}
          loading={profileExtraLoading}
          emptyMessage="该玩家暂未返回英雄点数数据"
        />
        <PlayerAssetsSummary
          summary={playerAssets.summary}
          status={playerAssets.status}
          errorCode={playerAssets.errorCode}
          emptyMessage="该玩家暂未返回资产数据。"
          onRefresh={playerAssets.refresh}
        />
        {encounterPage && encounterPage.total > 0 && onEncounterPageChange && onOpenEncounterMatch && <EncounteredGames
          page={encounterPage}
          loading={encounterLoading}
          error={encounterError}
          onPageChange={onEncounterPageChange}
          onOpenMatch={onOpenEncounterMatch}
        />}
      </aside>
      <article className="match-feed match-history-feed friend-match-feed">
      {loading && !matches.length && <MatchListSkeleton label="正在读取好友战绩..."/>}
      {error && !matches.length && <div className="empty-state league-error-state"><strong>好友战绩读取失败</strong><span>{error}</span></div>}
      {visibleMatches.length > 0 && <LiveMatchList
        matches={visibleMatches}
        championNames={championNames}
        expanded
        onOpen={openFriendMatch}
        expandedGameId={expandedFriendGameId}
        onOpenPlayer={onOpenPlayer}
        highlightPuuid={friend.id}
        items={items}
        perks={perks}
        spells={spells}
        augments={augments}
        renderExpanded={() => <Suspense fallback={<div className="match-detail-inline"><section className="match-detail-panel inline"><div className="empty-state">正在加载单局分析...</div></section></div>}>
          <MatchDetailPanel
            onAnalyze={onAnalyze}
            key={expandedFriendGameId}
            detail={detail}
            loading={detailLoading}
            error={detailError}
            championNames={championNames}
            augments={augments}
            spells={spells}
            onClose={closeFriendMatchDetail}
            onOpenPlayer={onOpenPlayer}
            inline
            focusPuuid={friend.id}
            jungleAnalysisByPuuid={jungleAnalysisByPuuid}
            onRequestJungleDetails={onRequestJungleDetails}
          />
        </Suspense>}
      />}
      {!loading && !error && !matches.length && <div className="empty-state">该好友暂未返回可查看的历史战绩</div>}
      <div className="history-pagination">
        <span>点击对局展开完整分析</span>
        <button type="button" disabled={loading || !hasMore} onClick={onLoadMore}>{loading ? "正在加载..." : hasMore ? "再加载 20 场" : "已经到底"}</button>
      </div>
      </article>
    </div>
  </div>;
}
