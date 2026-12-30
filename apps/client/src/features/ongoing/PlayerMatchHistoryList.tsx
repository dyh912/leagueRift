import { useMemo, useState } from "react";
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
  const firstVisible = Math.max(0, Math.floor(scrollOffset / itemHeight));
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
  const [scrollOffset, setScrollOffset] = useState(0);
  const itemHeight = 36;
  const viewportHeight = 6 * itemHeight;
  const overscan = 2;
  const items = matchHistory.items.slice(0, matchHistory.visibleCount);
  const range = useMemo(
    () => getPlayerMatchHistoryVirtualRange(items.length, scrollOffset, itemHeight, viewportHeight, overscan),
    [items.length, itemHeight, overscan, scrollOffset, viewportHeight],
  );
  const renderedItems = items.slice(range.start, range.end);

  return <div className="player-match-history-list">
    <div
      className="match-history-virtual-list"
      style={{ maxHeight: `${viewportHeight}px` }}
      onScroll={(event) => setScrollOffset(event.currentTarget.scrollTop)}
      data-rendered-count={renderedItems.length}
    >
      <span aria-hidden="true" style={{ height: range.start * itemHeight, flex: "0 0 auto" }}/>
      {renderedItems.map((item, index) => <PlayerMatchHistoryItem
        item={item}
        index={range.start + index}
        showBorder={matchHistory.showBorder}
        onPreview={onPreview}
        key={`${item.gameId}-${range.start + index}`}
      />)}
      <span aria-hidden="true" style={{ height: Math.max(0, (items.length - range.end) * itemHeight), flex: "0 0 auto" }}/>
    </div>

    {matchHistory.loading && <div className="match-history-overlay loading">
      <span>正在加载战绩</span>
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
