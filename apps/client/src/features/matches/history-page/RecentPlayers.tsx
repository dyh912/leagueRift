import { useMemo } from "react";
import type { MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { ProfileAssetImage } from "../../game-data/LolAssetImage";
import { collectEncounters } from "../history-support/filtersAndSelectors";
import "./RecentPlayers.css";

export function RecentPlayers({ matches, owner, onOpenPlayer }: {
  matches: RecentMatch[];
  owner?: string;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
}) {
  const sections = useMemo(() => [
    { title: "最近队友", players: collectEncounters(matches, "allyRoster", owner) },
    { title: "最近对手", players: collectEncounters(matches, "enemyRoster", owner) },
  ], [matches, owner]);
  if (!owner) return null;
  return <>{sections.map(({ title, players }) => players.length > 0 && <section className="history-recent-players" key={title}>
    <h3>{title}</h3>
    {players.map(player => <button key={player.puuid} type="button" disabled={!onOpenPlayer}
      title={`${player.gameName}${player.tagLine ? "#" + player.tagLine : ""} · 相遇 ${player.games} 场`}
      onClick={() => onOpenPlayer?.(player)}>
      <ProfileAssetImage id={player.profileIconId} loading="lazy" decoding="async" alt=""/>
      <span><strong>{player.gameName}</strong>{player.tagLine && <small>#{player.tagLine}</small>}</span>
      <em>{player.wins} 胜 {player.games - player.wins} 负</em>
    </button>)}
  </section>)}</>;
}
