import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { championName } from "../../game-data";
import { resolveProfileIcon as profileIcon } from "../game-data/gameData.assets";
import type { PlayerLiveGamePlayerRowProps } from "./PlayerLiveGameRoster";

export function PlayerLiveGamePlayerRow({ player, summary, championNames, onOpenPlayer }: PlayerLiveGamePlayerRowProps) {
  const label = player.gameName || "未知玩家";
  return <button
    type="button"
    className="player-live-player-row"
    onClick={() => onOpenPlayer(player)}
    title={`打开 ${label} 的战绩`}
  >
    <ChampionAssetImage className="player-live-champion-icon" id={player.championId ?? 0} loading="lazy" decoding="async" alt=""/>
    <span className="player-live-player-copy">
      <strong>{player.championId ? championName(player.championId, championNames) : "未知英雄"}</strong>
      <span>{label}{player.tagLine ? ` #${player.tagLine}` : ""}</span>
      {summary && <small>近期 {summary.games} 场 · 胜率 {Math.round(summary.winRate)}%</small>}
    </span>
    <img className="player-live-profile-icon" src={profileIcon(player.profileIconId)} loading="lazy" decoding="async" alt=""/>
  </button>;
}
