import { useEffect } from "react";
import type { LeagueSnapshot } from "@leaguerift/game-bridge";
import { rankedEmblem, rankedTierName } from "../../game-data";
import { useRankHistory } from "./useRankHistory";
import { RankHistoryTimeline } from "./RankHistoryTimeline";
import { rankHistoryErrorText } from "./rankHistoryErrors";
import type { RankQueueType } from "./rankHistory.types";
import "./RankHistoryDrawer.css";

const QUEUE_TABS: Array<{ id: RankQueueType; label: string }> = [
  { id: "RANKED_SOLO_5x5", label: "单双排" },
  { id: "RANKED_FLEX_SR", label: "灵活排位" },
];

function rankText(tier?: string | null, division?: string | null, lp?: number | null): string {
  if (!tier) return "—";
  if (["NA", "NONE", "UNRANKED"].includes(tier.trim().toUpperCase())) return "未定级";
  return `${rankedTierName(tier)}${division ? ` ${division}` : ""}${lp != null ? ` · ${lp} LP` : ""}`;
}

function dateText(timestamp?: number): string {
  if (!timestamp) return "尚未同步";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).format(timestamp);
}

export function RankHistoryDrawer({
  open,
  account,
  ranked,
  onClose,
}: {
  open: boolean;
  account: LeagueSnapshot["account"];
  ranked: LeagueSnapshot["ranked"];
  onClose: () => void;
}) {
  const { activeQueue, setActiveQueue, state, retry } = useRankHistory(open, account, ranked);
  const current = ranked.find((entry) => entry.queue === activeQueue);
  const participationCount = state.records.filter(
    (record) => record.status === "available" || record.status === "unranked",
  ).length;
  const emblem = rankedEmblem(current?.tier);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  return <div className="rank-history-backdrop" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <aside className="rank-history-drawer" role="dialog" aria-modal="true" aria-labelledby="rank-history-title">
      <header className="rank-history-header">
        <div>
          <span>RANKED CAREER</span>
          <h2 id="rank-history-title">历届排位</h2>
        </div>
        <button type="button" className="rank-history-close" aria-label="关闭历届排位" onClick={onClose}>×</button>
      </header>

      <nav className="rank-history-tabs" aria-label="排位队列">
        {QUEUE_TABS.map((tab) => <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={activeQueue === tab.id}
          className={activeQueue === tab.id ? "is-active" : ""}
          onClick={() => setActiveQueue(tab.id)}
        >{tab.label}</button>)}
      </nav>

      <section className="rank-history-summary" aria-label="段位概览">
        <div className="rank-history-summary-current">
          {emblem ? <img src={emblem} alt="当前段位徽章" /> : <span className="rank-history-summary-placeholder">♦</span>}
          <div><small>当前段位</small><strong>{rankText(current?.tier, current?.division, current?.leaguePoints)}</strong></div>
        </div>
        <div><small>历史最高</small><strong>{rankText(current?.highestTier, current?.highestDivision, current?.highestLeaguePoints)}</strong></div>
        <div><small>参加赛季数</small><strong>{participationCount}</strong></div>
      </section>

      {state.error && <div className="rank-history-error" role="status">
        <span>{rankHistoryErrorText(state.error)}</span>
        <button type="button" onClick={() => retry(activeQueue)}>重试</button>
      </div>}

      <RankHistoryTimeline state={state} />

      <footer className="rank-history-footer">
        <span>数据更新时间：{dateText(state.lastUpdatedAt)}</span>
        <span>队列数据独立保存</span>
      </footer>
    </aside>
  </div>;
}
