import { ChampionAssetImage } from "../game-data/LolAssetImage";
import type { ReactNode } from "react";
import type { LeagueSnapshot, MatchDetail, MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { championIcon } from "../../game-data";
import { JunglePathingTrigger } from "./JunglePathingCard";
import { PlayerAssetsSummary, PlayerChampionMasteryCard, playerAssetSummaryFromAccountAssets } from "./PlayerCollectionCards";
import { MatchOverviewSummary } from "./MatchOverviewSummary";

export type MatchEncounterPlayer = Pick<MatchRosterPlayer, "puuid" | "gameName" | "championId"> & {
  games: number;
  wins: number;
};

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
  encounters,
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
  encounters: {
    teammates: MatchEncounterPlayer[];
    opponents: MatchEncounterPlayer[];
  };
  championNames?: ReadonlyMap<number, string>;
  championAliases?: ReadonlyMap<number, string>;
  selectedChampionId?: number;
  junglePreference?: MatchOverviewJunglePreference;
  onSelectChampion: (championId: number) => void;
  onOpenPlayer: (player: MatchEncounterPlayer) => void;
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

    <PlayerAssetsSummary summary={playerAssetSummaryFromAccountAssets(assets, accountPuuid)}/>

    {([
      ["最近队友", encounters.teammates],
      ["最近对手", encounters.opponents],
    ] as const).map(([title, players]) => <section className="match-side-card encounter-card" key={title}>
      <h3>{title}</h3>
      {players.map((player) => <button type="button" onClick={() => onOpenPlayer(player)} key={player.puuid}>
        <ChampionAssetImage id={player.championId} loading="lazy" decoding="async" alt=""/>
        <span><strong>{player.gameName}</strong><small>{player.games} 场相遇</small></span>
        <b>{player.wins} 胜 {player.games - player.wins} 负</b>
      </button>)}
      {!players.length && <p>继续加载战绩后显示</p>}
    </section>)}
  </aside>;
}
