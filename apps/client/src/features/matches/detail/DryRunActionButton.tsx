import type { MatchCoreDetail } from "@leaguerift/game-bridge";
import { buildHistoricalMatchDraft, historicalDraftUnavailableReason, type OngoingAnalysisDraft } from "../../ongoing/analysisDraft";
import { HoverCard } from "./MatchDetailShared";

export function DryRunActionButton({ detail, focusPuuid, onAnalyze }: {
  detail?: MatchCoreDetail;
  focusPuuid?: string;
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
}) {
  const reason = historicalDraftUnavailableReason(detail);
  const label = reason ?? "对局分析模拟";
  return <HoverCard label={label} content={<span>{label}</span>}>
    <button type="button" className="detail-action-button" aria-label={label} title={label} disabled={Boolean(reason) || !onAnalyze}
      onClick={() => { if (detail && onAnalyze) { const draft = buildHistoricalMatchDraft(detail, focusPuuid); if (draft) onAnalyze(draft); } }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h10c3 0 5 3 5 7l-1 6c-.3 2-2 3-3.5 1L15 16H9l-2.5 3C5 21 3.3 20 3 18l-1-6c0-4 2-7 5-7Zm0 4v2H5v2h2v2h2v-2h2v-2H9V9H7Zm10 1a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/></svg>
    </button>
  </HoverCard>;
}
