import type { RecentMatch } from "@leaguerift/game-bridge";
import { JunglePathingTrigger } from "./JunglePathingCard";
import type { JungleAnalysisState, JungleRequest } from "./jungleAnalysisRuntime";

export function PlayerJunglePreferenceCard({ state, matches, onRequest, ...player }: {
  state?: JungleAnalysisState;
  matches: RecentMatch[];
  puuid?: string;
  platformId?: string;
  region?: string;
  championId?: number;
  playerName?: string;
  championNames?: ReadonlyMap<number, string>;
  onRequest?: (request?: JungleRequest) => void;
}) {
  const request = () => onRequest?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, region: player.region, scope: "profile" });
  return <div className="match-overview-jungle-card"><JunglePathingTrigger
    {...player} championTabsMode="all" profile={state?.profile}
    onRetry={() => onRequest?.({ puuid: player.puuid, platformId: player.platformId, region: player.region, scope: "profile", retry: true })} matches={state?.matches ?? matches.slice(0, 20)} details={state?.details}
    loading={state?.loading} loaded={state?.loaded} error={state?.error} diagnostics={state?.diagnostics}
    triggerMode="compact-card" showCopyAll={false} onOpen={request}
  /></div>;
}
