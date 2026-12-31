import { RecentPlayers } from "./history-page/RecentPlayers";
import type { ReactNode } from "react";
import type { LeagueSnapshot, MatchDetail, MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { JunglePathingTrigger } from "./JunglePathingCard";
import { PlayerAssetsSummary, PlayerChampionMasteryCard, playerAssetSummaryFromAccountAssets } from "./PlayerCollectionCards";
import { MatchOverviewSummary } from "./MatchOverviewSummary";

export type MatchOverviewJunglePreference = {
  matches: RecentMatch[];
  details: MatchDetail[];
  puuid?: string;
  championId?: number;
  playerName?: string;
  teamId?: 100 | 200;
  gameId?: string;
  loading?: boolean;
  platformId?: string;
  region?: string;
  loaded?: boolean;
  error?: string;
  profile?: import("./jungleAnalysisService").JunglePathingProfile;
  diagnostics?: import("./jungleAnalysisRuntime").JungleAnalysisDiagnostics;
  onRequest?: (request?: import("./jungleAnalysisRuntime").JungleRequest) => void;
};

export function MatchOverviewSidebar({
  controls,
  matches,
  assets,
  championMastery,
  recentMatches,
  championNames,
  championAliases,
  accountPuuid,
  selectedChampionId,
  junglePreference,
  onSelectChampion,
  onOpenPlayer,
}: {
  controls?: ReactNode;
  matches: RecentMatch[];
  assets?: LeagueSnapshot["assets"];
  championMastery?: LeagueSnapshot["championMastery"];
  accountPuuid?: string;
  recentMatches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  championAliases?: ReadonlyMap<number, string>;
  selectedChampionId?: number;
  junglePreference?: MatchOverviewJunglePreference;
  onSelectChampion: (championId: number) => void;
  onOpenPlayer: (player: MatchRosterPlayer) => void;
}) {
  return <aside className="match-history-sidebar">
    {controls}

    <MatchOverviewSummary
      matches={matches}
      championNames={championNames}
      selectedChampionId={selectedChampionId}
      onSelectChampion={onSelectChampion}
    />

    {junglePreference && <div className="match-overview-jungle-card">
      <JunglePathingTrigger
        championTabsMode="all"
        profile={junglePreference.profile}
        onRetry={() => junglePreference.onRequest?.({ puuid: junglePreference.puuid, platformId: junglePreference.platformId, scope: "profile", retry: true })}
        matches={junglePreference.matches}
        details={junglePreference.details}
        puuid={junglePreference.puuid}
        championId={junglePreference.championId}
        championNames={championNames}
        playerName={junglePreference.playerName}
        teamId={junglePreference.teamId}
        gameId={junglePreference.gameId}
        loading={junglePreference.loading}
        loaded={junglePreference.loaded}
        error={junglePreference.error}
        diagnostics={junglePreference.diagnostics}
        onOpen={() => junglePreference.onRequest?.({ puuid: junglePreference.puuid, championId: junglePreference.championId, platformId: junglePreference.platformId, region: junglePreference.region, scope: "profile" })}
        triggerMode="compact-card"
        showCopyAll={false}

      />
    </div>}

    <PlayerChampionMasteryCard
      mastery={championMastery}
      puuid={accountPuuid}
      championNames={championNames}
      championAliases={championAliases}
    />

    <RecentPlayers matches={recentMatches} owner={accountPuuid} onOpenPlayer={onOpenPlayer}/>
    <PlayerAssetsSummary summary={playerAssetSummaryFromAccountAssets(assets, accountPuuid)}/>
  </aside>;
}
