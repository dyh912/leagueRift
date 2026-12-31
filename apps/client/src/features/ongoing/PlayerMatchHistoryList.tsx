import { useEffect, useMemo, useRef, useState } from "react";
import { PlayerMatchHistoryItem } from "./PlayerMatchHistoryItem";
import type {
  OngoingMatchHistoryItemVM,
  OngoingPlayerMatchHistoryVM,
} from "./matchHistorySummaryVm";

type PlayerMatchHistoryListProps = {
  matchHistory: OngoingPlayerMatchHistoryVM;
  onPreview: (item: OngoingMatchHistoryItemVM) => void;
  onReload?: () => void;
};

export function getPlayerMatchHistoryVirtualRange(
  itemCount: number,
  scrollOffset: number,
  itemHeight = 36,
  viewportHeight = 216,
  overscan = 2,
): { start: number; end: number } {
  const firstVisible = Math.max(0, Math.min(itemCount - 1, Math.floor(scrollOffset / itemHeight)));
  return {
    start: Math.max(0, firstVisible - overscan),
    end: Math.min(itemCount, firstVisible + Math.ceil(viewportHeight / itemHeight) + overscan),
  };
}

export function PlayerMatchHistoryList({
  matchHistory,
  onPreview,
  onReload,
}: PlayerMatchHistoryListProps) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(360);
  const itemHeight = 36;
  const overscan = 2;

  // 随玩家卡片高度自适应测量历史战绩可视区高度，避免撑满视口后仍被截断在 6 场。
  useEffect(() => {
    const element = listRef.current;
    if (!element) return undefined;
    const measure = () => {
      const next = Math.round(element.getBoundingClientRect().height);
      if (next > 0) setViewportHeight(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const items = matchHistory.items.slice(0, matchHistory.visibleCount);
  const range = useMemo(
    () => getPlayerMatchHistoryVirtualRange(items.length, scrollOffset, itemHeight, viewportHeight, overscan),
    [items.length, itemHeight, overscan, scrollOffset, viewportHeight],
  );
  const renderedItems = items.slice(range.start, range.end);

  return <div className="player-match-history-list">
    <div
      ref={listRef}
      className="match-history-virtual-list"
      onScroll={(event) => setScrollOffset(event.currentTarget.scrollTop)}
      data-rendered-count={renderedItems.length}
    >
      <span aria-hidden="true" style={{ height: range.start * itemHeight, flex: "0 0 auto" }}/>
      {renderedItems.map((item, index) => <PlayerMatchHistoryItem
        item={item}
        showBorder={matchHistory.showBorder}
        onPreview={onPreview}
        key={`${item.gameId}-${range.start + index}`}
      />)}
      <span aria-hidden="true" style={{ height: Math.max(0, (items.length - range.end) * itemHeight), flex: "0 0 auto" }}/>
    </div>

    {matchHistory.loading && <div className="match-history-overlay loading">
      <span>正在加载战绩</span>
    </div>}

    {items.length > 0 && (matchHistory.deepLoading || matchHistory.deepError) && <div className="ongoing-history-sample-status" role="status">
      <span title={matchHistory.deepError}>{matchHistory.deepLoading ? "正在补充战绩…" : "补充战绩失败，已保留已加载记录"}</span>
      {!matchHistory.deepLoading && onReload && <button type="button" onClick={onReload}>重试</button>}
    </div>}

    {!matchHistory.loading && matchHistory.error && <div className="match-history-overlay error">
      <span>战绩加载失败</span>
      {onReload && <button type="button" onClick={onReload}>重新加载</button>}
    </div>}

    {!matchHistory.loading && !matchHistory.error && !matchHistory.items.length && <div className="match-history-overlay empty">
      <span>暂无战绩</span>
    </div>}
  </div>;
}
