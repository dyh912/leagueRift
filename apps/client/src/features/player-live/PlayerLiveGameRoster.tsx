import type {
  CurrentGamePlayerStats,
  RemoteLiveGame,
  RemoteLiveGamePlayer,
} from "@leaguerift/game-bridge";
import { PlayerLiveGamePlayerRow } from "./PlayerLiveGamePlayerRow";

export interface PlayerLiveGamePlayerRowProps {
  player: RemoteLiveGamePlayer;
  summary?: CurrentGamePlayerStats;
  championNames?: ReadonlyMap<number, string>;
  onOpenPlayer: (player: RemoteLiveGamePlayer) => void;
}

export function PlayerLiveGameRoster({
  game,
  summaries,
  championNames,
  onOpenPlayer,
}: {
  game: RemoteLiveGame;
  summaries: Record<string, CurrentGamePlayerStats>;
  championNames?: ReadonlyMap<number, string>;
  onOpenPlayer: (player: RemoteLiveGamePlayer) => void;
}) {
  const renderTeam = (label: string, players: RemoteLiveGamePlayer[]) => <section className="player-live-team">
    <div className="player-live-team-heading"><strong>{label}</strong><span>{players.length} 人</span></div>
    <div className="player-live-team-list">
      {players.map((player) => <PlayerLiveGamePlayerRow
        key={player.puuid}
        player={player}
        summary={summaries[player.puuid]}
        championNames={championNames}
        onOpenPlayer={onOpenPlayer}
      />)}
      {!players.length && <span className="player-live-team-empty">暂未返回阵容成员</span>}
    </div>
  </section>;
  return <div className="player-live-roster">
    {renderTeam("蓝色方", game.blueTeam)}
    {renderTeam("红色方", game.redTeam)}
  </div>;
}
