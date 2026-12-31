import { ChampionIcon } from "../../shared/assets/ChampionIcon";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";

type PlayerMatchHistoryItemProps = {
  item: OngoingMatchHistoryItemVM;
  showBorder?: boolean;
  onPreview: (item: OngoingMatchHistoryItemVM) => void;
};

export function PlayerMatchHistoryItem({
  item,
  showBorder = false,
  onPreview,
}: PlayerMatchHistoryItemProps) {
  return <button
    type="button"
    className={`player-match-history-item ${item.tone} ${showBorder ? "bordered" : ""}`}
    onClick={() => onPreview(item)}
    aria-haspopup="dialog"
    title={`查看 ${item.queueName} 战绩详情`}
  >
    <ChampionIcon
      championId={item.championId}
      size={24}
      className="match-history-champion-icon"
      title={item.championName}
    />
    <span className="match-history-info">
      <strong title={item.queueName}>{item.queueName}</strong>
      <small>{item.timeText}<b>{item.resultText}</b></small>
    </span>
    <em>{item.kdaText}</em>
  </button>;
}
