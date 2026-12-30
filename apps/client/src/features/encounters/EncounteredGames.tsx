import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { useEffect, useState } from "react";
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
  const [views, setViews] = useState<Record<string, EncounterGameViewModel>>({});
  const pageCount = page ? Math.max(1, Math.ceil(page.total / Math.max(1, page.pageSize))) : 1;

  useEffect(() => {
    let cancelled = false;
    const records = page?.data ?? [];
    setViews(Object.fromEntries(records.map((record) => [record.gameId, { ...fallbackView(record), loading: true }])));
    if (!records.length) return () => { cancelled = true; };
    void loadEncounterGameViews(records, (view) => {
      if (cancelled) return;
      setViews(current => ({ ...current, [view.record.gameId]: view }));
    });
    return () => {
      cancelled = true;
    };
  }, [page]);

  if (!page?.total && !loading && !error) return null;

  return <section className="encountered-games-panel">
    <header className="encountered-games-header">
      <strong>历史对局 ({page?.total ?? 0})</strong>
      <div className="encountered-games-pagination">
        <button type="button" disabled={!page || page.page <= 1 || loading} onClick={() => onPageChange((page?.page ?? 1) - 1)} aria-label="上一页">‹</button>
        <span>{page?.page ?? 1} / {pageCount}</span>
        <button type="button" disabled={!page || page.page >= pageCount || loading} onClick={() => onPageChange((page?.page ?? 1) + 1)} aria-label="下一页">›</button>
      </div>
    </header>
    {loading && <div className="encountered-games-state">正在读取共同对局...</div>}
    {error && <div className="encountered-games-state error">{error}</div>}
    {!loading && !error && <div className="encountered-games-list">
      {(page?.data ?? []).map((record) => <EncounterGameRow
        key={`${record.id}-${record.gameId}`}
        view={views[record.gameId] ?? fallbackView(record)}
        onOpenMatch={onOpenMatch}
        showPlacement={false}
      />)}
    </div>}
  </section>;
}
