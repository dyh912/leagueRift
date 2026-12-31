import { deleteEncounteredGame } from "../../bridge";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { useEffect, useRef, useState } from "react";
import type { EncounterPage, EncounteredGameRecord } from "@leaguerift/game-bridge";
import {
  buildEncounterGameViewModel,
  loadEncounterGameViews,
  type EncounterGameViewModel,
} from "./encounterHistory";
import "./EncounteredGames.css";

function kda(player?: EncounterGameViewModel["self"]): string {
  return player && player.kills !== undefined && player.deaths !== undefined && player.assists !== undefined
    ? `${player.kills}/${player.deaths}/${player.assists}` : "-/-/-";
}

function resultLabel(player: EncounterGameViewModel["self"] | undefined, showPlacement: boolean): string {
  if (!player) return "未知";
  if (showPlacement && player.placement !== undefined && player.placement > 0) return `第 ${player.placement} 名`;
  return player.win === undefined ? "未知" : player.win ? "胜" : "负";
}

function resultTone(player: EncounterGameViewModel["self"] | undefined): "win" | "loss" | "unknown" {
  return player?.win === true ? "win" : player?.win === false ? "loss" : "unknown";
}

export function EncounterGameRow({
  view,
  onOpenMatch,
  compact = false,
  showPlacement = true,
}: {
  view: EncounterGameViewModel;
  onOpenMatch: (gameId: string) => void;
  compact?: boolean;
  showPlacement?: boolean;
}) {
  return <button
    type="button"
    className={`encounter-game-row relation-${view.relation} ${compact ? "compact" : ""}`}
    onClick={() => onOpenMatch(view.record.gameId)}
    title="打开这场共同对局的战绩摘要"
    aria-busy={view.loading || undefined}
  >
    <span className="encounter-game-row-top">
      <strong>{view.relation === "ally" ? "队友" : view.relation === "enemy" ? "对手" : "共同对局"}</strong>
      <span>{view.queueLabel}</span>
      <time>{view.dateLabel}</time>
    </span>
    {view.detailsAvailable
      ? <span className="encounter-game-players">
        <span className="encounter-game-player">
          {view.self && <ChampionAssetImage id={view.self.championId} metadataIcon={view.self.championIconUrl} loading="lazy" decoding="async" alt=""/>}
          <span>{kda(view.self)}</span>
          <em className={`result-${resultTone(view.self)}`}>{resultLabel(view.self, showPlacement && Boolean(view.isArena))}</em>
        </span>
        <i>×</i>
        <span className="encounter-game-player">
          {view.target && <ChampionAssetImage id={view.target.championId} metadataIcon={view.target.championIconUrl} loading="lazy" decoding="async" alt=""/>}
          <span>{kda(view.target)}</span>
          <em className={`result-${resultTone(view.target)}`}>{resultLabel(view.target, showPlacement && Boolean(view.isArena))}</em>
        </span>
      </span>
      : <span className="encounter-game-row-unavailable">{view.loading ? "正在读取这场共同对局…" : "共同对局记录存在，但当前无法获取该场完整战绩。"}</span>}
  </button>;
}

function fallbackView(record: EncounteredGameRecord): EncounterGameViewModel {
  return buildEncounterGameViewModel(record, undefined);
}

export function EncounteredGames({
  page,
  loading,
  error,
  onPageChange,
  onOpenMatch,
}: {
  page?: EncounterPage;
  loading?: boolean;
  error?: string;
  onPageChange: (page: number) => void;
  onOpenMatch: (gameId: string) => void;
}) {
  const [confirm, setConfirm] = useState<number>();
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  async function remove(record: EncounteredGameRecord) {
    if (!page || record.id <= 0 || removing) return;
    setRemoving(true);
    setRemoveError("");
    try {
      await deleteEncounteredGame(record.id);
      setConfirm(undefined);
      onPageChange(page.data.length === 1 ? Math.max(1, page.page - 1) : page.page);
    } catch {
      setRemoveError("删除失败，请重试");
    } finally {
      setRemoving(false);
    }
  }
  const root = useRef<HTMLElement>(null);
  const [nearby, setNearby] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (!root.current || nearby) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setNearby(true);
    }, { rootMargin: "160px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [nearby, page, loading, error]);
  const [views, setViews] = useState<Record<string, EncounterGameViewModel>>({});
  const pageCount = page ? Math.max(1, Math.ceil(page.total / Math.max(1, page.pageSize))) : 1;

  useEffect(() => {
    setConfirm(undefined);
    setRemoveError("");
    let cancelled = false;
    const records = page?.data ?? [];
    setViews(Object.fromEntries(records.map((record) => [record.gameId, { ...fallbackView(record), loading: true }])));
    if (!nearby || !records.length) return () => { cancelled = true; };
    void loadEncounterGameViews(records, (view) => {
      if (cancelled) return;
      setViews(current => ({ ...current, [view.record.gameId]: view }));
    }, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [page, nearby]);

  if (!page && !loading && !error) return null;

  return <section ref={root} className="encountered-games-panel">
    <header className="encountered-games-header">
      <strong>历史对局 ({page?.total ?? 0})</strong>
      {pageCount > 1 && <div className="encountered-games-pagination">
        <button type="button" disabled={removing || !page || page.page <= 1 || loading} onClick={() => onPageChange((page?.page ?? 1) - 1)} aria-label="上一页">‹</button>
        <span>{page?.page ?? 1} / {pageCount}</span>
        <button type="button" disabled={removing || !page || page.page >= pageCount || loading} onClick={() => onPageChange((page?.page ?? 1) + 1)} aria-label="下一页">›</button>
      </div>}
    </header>
    {loading && <div className="encountered-games-state">正在读取共同对局...</div>}
    {error && <div className="encountered-games-state error">{error}
      <button type="button" onClick={() => onPageChange(page?.page ?? 1)}>重试</button>
    </div>}
    {!loading && !error && !page?.total && <div className="encountered-games-state">暂无共同对局</div>}
    {removeError && <div role="alert" className="encountered-games-state error">{removeError}</div>}
    {!loading && !error && <div className="encountered-games-list">
      {page?.data.map(record => <div className="encounter-history-entry" key={record.id}>
        <EncounterGameRow view={views[record.gameId] ?? fallbackView(record)} onOpenMatch={onOpenMatch} showPlacement={false}/>
        {record.id > 0 && <button className="encounter-history-delete" type="button" disabled={removing}
          aria-label={`删除共同对局 ${record.gameId}`} onClick={() => setConfirm(record.id)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>
          </svg>
        </button>}
        {confirm === record.id && <div className="encounter-history-confirm" onKeyDown={event => {
          if (event.key === "Escape" && !removing) setConfirm(undefined);
        }}>
          删除本机记录？
          <button type="button" disabled={removing} onClick={() => void remove(record)}>确认删除</button>
          <button type="button" disabled={removing} autoFocus onClick={() => setConfirm(undefined)}>取消</button>
        </div>}
      </div>)}
    </div>}
  </section>;
}
