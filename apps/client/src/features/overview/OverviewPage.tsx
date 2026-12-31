import { lazy, Suspense, useMemo, useState } from "react";
import type { ClientInstallationKind, GameClientState, LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import { PageContainer } from "../../ui/primitives";
import { OverviewAchievementCard } from "../achievements/components/OverviewAchievementCard";
import { useAchievementSnapshot } from "../achievements/services/useAchievementSnapshot";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { StartupPane } from "../startup/StartupPane";
import { RankCard, RecentOverviewMatch } from "./sections/OverviewMatchAndRankCards";
import { buildChampionBadges, buildRoleSummaries } from "./sections/overviewHelpers";
import { SummonerIdentityCard } from "./SummonerIdentityCard";
import { useSummonerIdentity } from "./summonerIdentityService";
import "./OverviewPage.css";

const RankHistoryDrawerLazy = lazy(() => import("../ranked/RankHistoryDrawer").then((module) => ({
  default: module.RankHistoryDrawer,
})));

export function OverviewPage({
  league,
  leagueReady,
  client,
  desktop,
  error,
  championNames,
  onOpenMatches,
  onOpenAchievements,
  onOpenDetail,
  onLaunchClient,
  recentMatches,
}: {
  league?: LeagueSnapshot;
  leagueReady: boolean;
  client: GameClientState;
  desktop: boolean;
  error?: string;
  championNames?: ReadonlyMap<number, string>;
  onOpenMatches: () => void;
  onOpenAchievements?: () => void;
  onOpenDetail: (gameId: string) => void;
  onReconnect: () => void;
  onLaunchClient: (kind: ClientInstallationKind) => Promise<boolean>;
  recentMatches?: RecentMatch[];
}) {
  const [rankHistoryOpen, setRankHistoryOpen] = useState(false);
  const solo = league?.ranked.find((entry) => entry.queue === "RANKED_SOLO_5x5");
  const flex = league?.ranked.find((entry) => entry.queue === "RANKED_FLEX_SR");
  const matches = league?.matches ?? [];
  const overviewMatches = matches.length ? matches : (recentMatches ?? []);
  const recentDisplayMatches = recentMatches?.length ? recentMatches : overviewMatches;
  const recentPanelMatches = recentDisplayMatches.slice(0, 10);
  const championBadges = useMemo(
    () => buildChampionBadges(overviewMatches, championNames),
    [overviewMatches, championNames],
  );
  const roleSummaries = useMemo(() => buildRoleSummaries(overviewMatches), [overviewMatches]);
  const achievementState = useAchievementSnapshot({
    matches: overviewMatches,
    selfPuuid: league?.account?.puuid,
    championCount: championBadges.length,
    soloRankedGames: solo ? solo.wins + solo.losses : 0,
    soloDuelCount: 0,
    tournamentCount: 0,
    friendsCount: 0,
    voiceCount: 0,
    includeCloud: false,
    scopeKey: league?.account?.puuid,
  });
  const identityViewModel = useSummonerIdentity({
    account: league?.account,
    ranked: league?.ranked ?? [],
    matches: league?.account?.puuid ? league.matches : [],
    championNames,
    championMastery: league?.championMastery,
  });

  if (!leagueReady) {
    return <section className="page active feature-page overview-page rift-overview-page ui-overview-page">
      <PageContainer>
        <div className="rift-overview-startup-shell">
          <StartupPane
            client={client}
            desktop={desktop}
            error={error}
            onLaunch={onLaunchClient}
          />
        </div>
      </PageContainer>
    </section>;
  }

  return <section className="page active feature-page overview-page rift-overview-page ui-overview-page">
    <PageContainer className="rift-overview-container">
      <div className="rift-overview-shell rift-overview-shell--local-only">
        <main className="rift-overview-main">
          <div className="rift-overview-dashboard-grid">
            <div className="rift-overview-primary-column">
              <section className="rift-overview-hero-grid">
                <SummonerIdentityCard
                  viewModel={identityViewModel}
                  achievementGem={{
                    tier: achievementState.snapshot.tier.id,
                    tierName: achievementState.snapshot.tier.name,
                    totalPoints: achievementState.snapshot.totalPoints,
                    visible: achievementState.loadout.showAvatarGem,
                    onOpenAchievements,
                  }}
                />

                <RankCard title="单双排" entry={solo} onOpenHistory={() => setRankHistoryOpen(true)} />
                <RankCard title="灵活组排" entry={flex} onOpenHistory={() => setRankHistoryOpen(true)} />
              </section>

              <section className="rift-content-grid rift-recent-priority-grid">
                <article className="rift-panel rift-recent-panel rift-match-showcase-panel">
                  <div className="rift-match-form-strip" aria-label="最近战绩总览">
                    {recentDisplayMatches.map((match) => <span
                      key={`form-${match.gameId}`}
                      className={match.win ? "win" : "loss"}
                      title={`${match.win ? "胜利" : "失败"} · ${championName(match.championId, championNames)}`}
                    />)}
                    {!recentDisplayMatches.length && <em>等待近期对局数据</em>}
                  </div>
                  <div className="rift-overview-match-list">
                    {recentPanelMatches.map((match) => <RecentOverviewMatch
                      key={match.gameId}
                      match={match}
                      championNames={championNames}
                      onOpenDetail={onOpenDetail}
                    />)}
                    {!recentDisplayMatches.length && <div className="rift-empty-inline">连接客户端后显示最近对局</div>}
                  </div>
                </article>
              </section>
            </div>

            <aside className="rift-overview-side-stack" aria-label="概览资料">
              <article className="rift-lane-card">
                <div className="rift-card-heading">
                  <span>近期表现</span>
                  <button type="button" onClick={onOpenMatches}>近20场</button>
                </div>
                <div className="rift-lane-list">
                  {roleSummaries.map((role) => <div key={role.key} className="rift-lane-row">
                    <span>{role.name}</span>
                    <strong>{role.record}</strong>
                    <i style={{ width: `${role.winRate}%` }} />
                    <em>{role.winRate}%</em>
                  </div>)}
                  {!roleSummaries.length && <div className="rift-empty-inline">等待近期对局数据</div>}
                </div>
              </article>

              <article className="rift-panel rift-hero-badges rift-hero-badges-compact">
                <div className="rift-panel-heading">
                  <div>
                    <span className="rift-section-kicker">英雄徽章收藏</span>
                    <h3>常用英雄</h3>
                  </div>
                  <div className="rift-filter-tabs">
                    <button className="active" type="button">全部</button>
                    <button type="button">传奇</button>
                    <button type="button">史诗</button>
                    <button type="button">稀有</button>
                    <button type="button">普通</button>
                  </div>
                </div>
                <div className="rift-badge-grid">
                  {championBadges.slice(0, 20).map((badge) => <button
                    key={badge.championId}
                    className={`rift-champion-badge ${badge.tierClass}`}
                    type="button"
                    onClick={onOpenMatches}
                    title={`${badge.name} · ${badge.games} 场 · ${badge.winRate}% 胜率`}
                  >
                    <ChampionAssetImage id={badge.championId} alt={badge.name} loading="lazy" />
                    <span>{badge.tier}</span>
                  </button>)}
                  {!championBadges.length && Array.from({ length: 12 }, (_, index) => <div className="rift-champion-badge empty" key={index}>
                    <span>待解锁</span>
                  </div>)}
                  {championBadges.length > 20 && <div className="rift-more-badges">+{championBadges.length - 20}</div>}
                </div>
              </article>

              <OverviewAchievementCard
                snapshot={achievementState.snapshot}
                loadout={achievementState.loadout}
                onExpand={() => onOpenAchievements?.()}
              />
            </aside>
          </div>
        </main>
      </div>
    </PageContainer>
    {rankHistoryOpen && league && <Suspense fallback={null}>
      <RankHistoryDrawerLazy
        open
        account={league.account}
        ranked={league.ranked}
        onClose={() => setRankHistoryOpen(false)}
      />
    </Suspense>}
  </section>;
}
