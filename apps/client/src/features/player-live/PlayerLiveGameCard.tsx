import { useEffect, useMemo, useState } from "react";
import type {
  CurrentGamePlayerStats,
  MatchRosterPlayer,
  RemoteLiveGamePlayer,
} from "@leaguerift/game-bridge";
import { getCurrentGamePlayerSummaries, launchRemoteSpectate } from "../../bridge";
import { PlayerLiveGameRoster } from "./PlayerLiveGameRoster";
import { usePlayerLiveGame } from "./usePlayerLiveGame";
import {
  formatLiveGameDuration,
  playerLiveGameMessage,
  remotePlayerToRosterPlayer,
  summariesByPuuid,
} from "./playerLiveGameVm";
import "./PlayerLiveGameCard.css";

function playerIds(players: RemoteLiveGamePlayer[]): string[] {
  return players.map((player) => player.puuid).filter(Boolean);
}

export function PlayerLiveGameCard({
  puuid,
  platformId,
  championNames,
  onOpenPlayer,
}: {
  puuid: string;
  platformId?: string;
  championNames?: ReadonlyMap<number, string>;
  onOpenPlayer: (player: MatchRosterPlayer) => void;
}) {
  const { snapshot, phase, loading, error, refresh } = usePlayerLiveGame(puuid, platformId);
  const [expanded, setExpanded] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, CurrentGamePlayerStats>>({});
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [spectateLoading, setSpectateLoading] = useState(false);
  const [spectateMessage, setSpectateMessage] = useState<string>();
  const game = snapshot?.game;
  const rosterIds = useMemo(
    () => game ? playerIds([...game.blueTeam, ...game.redTeam]) : [],
    [game],
  );

  useEffect(() => {
    setExpanded(false);
    setSummaries({});
    setSpectateMessage(undefined);
  }, [game?.gameId, puuid]);

  if (!snapshot && phase === "checking") {
    return <article className="player-live-card player-live-card--checking" aria-live="polite">
      <div className="player-live-card-status"><span className="player-live-status-dot"/>正在查询当前对局...</div>
    </article>;
  }

  if (!game || phase !== "in-game") {
    return <article className={`player-live-card player-live-card--${phase}`} aria-live="polite">
      <div className="player-live-card-status">
        <span className="player-live-card-status-title">{playerLiveGameMessage(phase)}</span>
        {error && <small>{error}</small>}
      </div>
      <button type="button" className="player-live-refresh-button" onClick={() => refresh()} disabled={loading} title="立即刷新">↻</button>
    </article>;
  }

  const queueLabel = game.queueName ?? (game.queueId ? `模式 ${game.queueId}` : "当前对局");
  const mapLabel = game.mapName ?? (game.mapId === 11 ? "召唤师峡谷" : "当前地图");
  const loadSummaries = async () => {
    if (summaryLoading || Object.keys(summaries).length || !rosterIds.length) {
      setExpanded(true);
      return;
    }
    setExpanded(true);
    setSummaryLoading(true);
    try {
      const results = await getCurrentGamePlayerSummaries(rosterIds, 8);
      setSummaries(summariesByPuuid(results));
    } catch {
      setSummaries({});
    } finally {
      setSummaryLoading(false);
    }
  };
  const launchSpectate = async () => {
    if (!snapshot.spectate.available || spectateLoading) return;
    setSpectateLoading(true);
    setSpectateMessage(undefined);
    try {
      const result = await launchRemoteSpectate(puuid, platformId);
      setSpectateMessage(result.message ?? (result.success ? "已请求启动观战" : "暂时无法观战"));
    } catch {
      setSpectateMessage("观战请求暂时不可用");
    } finally {
      setSpectateLoading(false);
    }
  };

  return <article className="player-live-card player-live-card--in-game">
    <header className="player-live-card-header">
      <div>
        <div className="player-live-card-title"><span className="player-live-status-dot"/>正在游戏</div>
        <div className="player-live-card-meta">{queueLabel} · {mapLabel}</div>
      </div>
      <div className="player-live-card-actions">
        <span className="player-live-duration">{formatLiveGameDuration(game.gameLengthSeconds)}</span>
        <button type="button" className="player-live-refresh-button" onClick={() => refresh()} disabled={loading} title="立即刷新">↻</button>
      </div>
    </header>
    <PlayerLiveGameRoster
      game={game}
      summaries={summaries}
      championNames={championNames}
      onOpenPlayer={(player) => onOpenPlayer(remotePlayerToRosterPlayer(player))}
    />
    <footer className="player-live-card-footer">
      <button type="button" className="player-live-expand-button" onClick={() => void loadSummaries()}>
        {expanded ? "收起双方数据" : "展开双方数据"}
      </button>
      {snapshot.spectate.available ? <button type="button" className="player-live-spectate-button" onClick={() => void launchSpectate()} disabled={spectateLoading}>
        {spectateLoading ? "启动中..." : "观战"}
      </button> : snapshot.spectate.reason === "当前客户端或该模式暂不允许观战" ? <button type="button" className="player-live-spectate-button" disabled title={snapshot.spectate.reason}>无法观战</button> : null}
    </footer>
    {summaryLoading && <div className="player-live-summary-status">正在读取双方近期战绩...</div>}
    {spectateMessage && <div className="player-live-summary-status">{spectateMessage}</div>}
  </article>;
}
