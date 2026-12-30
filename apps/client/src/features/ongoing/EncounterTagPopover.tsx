import type { EncounterSummary } from "@leaguerift/game-bridge";
import { positionName } from "../../game-data";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { GameAssetImage } from "../game-data/GameAssetImage";
import type { EncounterGameViewModel, EncounterParticipantViewModel } from "../encounters/encounterHistory";

function encounterDate(timestamp: number | undefined): Date | undefined {
  if (!timestamp || !Number.isFinite(timestamp)) return;
  const date = new Date(timestamp > 10_000_000_000 ? timestamp : timestamp * 1000);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function formatDate(date: Date, full = false): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${full ? `${date.getFullYear()}-` : ""}${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function relativeDate(date: Date): string {
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const units = [[31536000, "year"], [2592000, "month"], [86400, "day"], [3600, "hour"], [60, "minute"], [1, "second"]] as const;
  const [size, unit] = units.find(([size]) => Math.abs(seconds) >= size) ?? units[units.length - 1];
  return new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto" }).format(Math.round(seconds / size), unit);
}

function Placement({ player, isArena }: { player?: EncounterParticipantViewModel; isArena?: boolean }) {
  return isArena && player?.placement !== undefined && player.placement > 0
    ? <span className={`encounter-tag-result ${player.win === true ? "win" : player.win === false ? "loss" : "unknown"}`}>（第 {player.placement} 名）</span> : null;
}

function ParticipantStats({ player, isArena }: { player?: EncounterParticipantViewModel; isArena?: boolean }) {
  if (!player) return <span className="encounter-tag-unavailable">—</span>;
  return <>
    <Placement player={player} isArena={isArena}/>
    {player.lane && player.laneIconUrl && <GameAssetImage className="encounter-tag-lane" candidates={[player.laneIconUrl]} alt={positionName(player.lane)} title={positionName(player.lane)}/>}
    <ChampionAssetImage className="encounter-tag-champion" id={player.championId} metadataIcon={player.championIconUrl} alt={player.championName} title={player.championName}/>
    <span className="encounter-tag-kda"><span>{player.kills ?? "-"}</span><span>/</span><span>{player.deaths ?? "-"}</span><span>/</span><span>{player.assists ?? "-"}</span></span>
  </>;
}

/** 仅用于实时对局标签；好友历史仍保留其独立行布局。 */
export function EncounterTagPopover({ summary, views, onOpenMatch }: {
  summary: EncounterSummary;
  views: EncounterGameViewModel[];
  onOpenMatch?: (gameId: string) => void;
}) {
  const latest = encounterDate(summary.lastMetAt ?? Math.max(0, ...summary.recentGames.map(record => record.encounteredAt)));
  return <>
    <div className="encounter-tag-heading">
      <div>最近{latest ? <>在 <time dateTime={latest.toISOString()}>{formatDate(latest, true)}</time> </> : "曾"}遇到过该玩家，共遇到过 {summary.total} 次</div>
      <div>仅显示最近 {Math.min(5, summary.recentGames.length)} 场对局</div>
    </div>
    {views.length ? <div className="encounter-tag-table-scroll"><table className="encounter-tag-table" aria-label="共同历史对局">
      <colgroup><col className="encounter-tag-id-column"/><col/><col/></colgroup>
      <thead><tr><th scope="col">对局 ID</th><th scope="col">对局日期</th><th scope="col">对局详情</th></tr></thead>
      <tbody>{views.map(view => {
        const date = encounterDate(view.record.encounteredAt);
        const tone = view.self?.win === true ? "win" : view.self?.win === false ? "loss" : "unknown";
        return <tr key={`${view.record.id}-${view.record.gameId}`} aria-busy={view.loading || undefined}>
          <td><button className="encounter-tag-inspect" type="button" disabled={!onOpenMatch} onClick={() => onOpenMatch?.(view.record.gameId)}>查看 {view.record.gameId}</button></td>
          <td>{date ? <time dateTime={date.toISOString()} title={formatDate(date, true)}>{formatDate(date)}（{relativeDate(date)}）</time> : "未知时间"}</td>
          <td>{view.detailsAvailable ? <div className="encounter-tag-stats" title={view.queueLabel}>
            <span className={`encounter-tag-result ${tone}`}>{tone === "win" ? "胜利" : tone === "loss" ? "失败" : "未知"}</span>
            <Placement player={view.self} isArena={view.isArena}/>
            <span className={`encounter-tag-relation ${view.relation}`}>{view.relation === "ally" ? "友" : view.relation === "enemy" ? "敌" : "—"}</span>
            <ParticipantStats player={view.self}/>
            <span className="encounter-tag-divider" aria-hidden="true"/>
            <ParticipantStats player={view.target} isArena={view.isArena}/>
          </div> : <span className="encounter-tag-unavailable">{view.loading ? "正在读取这场共同对局…" : "暂时无法获取完整战绩"}</span>}</td>
        </tr>;
      })}</tbody>
    </table></div> : <div className="encounter-tag-empty">暂无可展示的共同对局记录</div>}
  </>;
}
