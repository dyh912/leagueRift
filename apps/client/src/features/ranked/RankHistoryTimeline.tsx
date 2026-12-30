import { useState } from "react";
import { rankedEmblem, rankedTierName } from "../../game-data";
import type { RankHistoryTimelineRow, RankQueueHistoryState } from "./rankHistory.types";
import "./RankHistoryDrawer.css";

interface TimelineGroup {
  key: string;
  label: string;
  rows: RankHistoryTimelineRow[];
  collapsible: boolean;
}

function timelineGroups(rows: RankHistoryTimelineRow[]): TimelineGroup[] {
  const groups = new Map<string, TimelineGroup>();
  for (const row of rows) {
    const { season } = row;
    if (season.era === "annual-season" || season.era === "split") {
      const key = String(season.year);
      const existing = groups.get(key);
      if (existing) existing.rows.push(row);
      else groups.set(key, {
        key,
        label: season.era === "split"
          ? `S${season.legacySeason} · ${season.year}`
          : String(season.year),
        rows: [row],
        collapsible: true,
      });
    } else {
      groups.set(season.id, {
        key: season.id,
        label: legacySeasonLabel(row),
        rows: [row],
        collapsible: false,
      });
    }
  }
  return [...groups.values()];
}

function tierLabel(tier?: string | null, division?: string | null): string {
  if (!tier) return "—";
  const name = rankedTierName(tier);
  return division ? `${name} ${division}` : name;
}

function legacySeasonLabel(row: RankHistoryTimelineRow): string {
  if (row.season.legacySeason === 1) return "S1 · 2010–2011";
  if (row.season.legacySeason === 2) return "S2 · 2011–2012";
  return `${row.season.displayName} · ${row.season.year}`;
}

function RankSeasonRow({ row }: { row: RankHistoryTimelineRow }) {
  const finalRank = row.status === "available"
    ? tierLabel(row.endTier, row.endDivision)
    : row.status === "unranked"
      ? "未定级"
      : row.status === "queue-not-existed"
        ? "当赛季无此队列"
        : "—";
  const emblem = row.status === "available" ? rankedEmblem(row.endTier ?? row.peakTier ?? undefined) : undefined;
  return <article className={`rank-history-row is-${row.status}`}>
    <span className="rank-history-row-season">{row.season.displayName}</span>
    <span className="rank-history-row-emblem" aria-hidden="true">
      {emblem ? <img src={emblem} alt="" /> : <i>{row.status === "unranked" ? "○" : "·"}</i>}
    </span>
    <span className="rank-history-row-final">
      <small>最终段位</small>
      <strong>{finalRank}</strong>
    </span>
    <span className="rank-history-row-peak">
      <small>历史最高</small>
      <strong>{row.status === "available" ? tierLabel(row.peakTier, row.peakDivision) : "—"}</strong>
    </span>
    {row.games != null && <span className="rank-history-row-games">{row.games} 场</span>}
  </article>;
}

export function RankHistoryTimeline({ state }: { state: RankQueueHistoryState }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const groups = timelineGroups(state.timelineRows);

  if (state.status === "loading" && !state.records.length) {
    return <div className="rank-history-skeleton" aria-label="正在加载历届段位">
      {Array.from({ length: 6 }, (_, index) => <div className="rank-history-skeleton-row" key={index} />)}
    </div>;
  }

  return <div className="rank-history-timeline">
    {groups.map((group) => {
      const isCollapsed = collapsed.has(group.key);
      return <section className={`rank-history-group${group.collapsible ? " is-collapsible" : ""}`} key={group.key}>
        {group.collapsible
          ? <button
              className="rank-history-group-heading"
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() => setCollapsed((current) => {
                const next = new Set(current);
                if (next.has(group.key)) next.delete(group.key);
                else next.add(group.key);
                return next;
              })}
            >
              <span aria-hidden="true">{isCollapsed ? "▶" : "▼"}</span>
              <strong>{group.label}</strong>
              <small>{group.rows.length} 个阶段</small>
            </button>
          : <h3 className="rank-history-group-heading rank-history-single-heading"><strong>{group.label}</strong></h3>}
        {!isCollapsed && <div className="rank-history-group-rows">
          {group.rows.map((row) => <RankSeasonRow key={row.season.id} row={row} />)}
        </div>}
      </section>;
    })}
    {state.status === "error" && <p className="rank-history-empty-note">
      历史服务暂不可用，当前展示本地已保存记录与尚未找到的赛季。可点击“重试”刷新。
    </p>}
  </div>;
}
