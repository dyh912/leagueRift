import type { MatchCoreDetail } from "@leaguerift/game-bridge";
import { HoverCard } from "../detail/MatchDetailShared";
import { useMatchReplay } from "./useMatchReplay";
import { replayCanAct, replayTooltip } from "./replayModel";

export function ReplayActionButton({ detail }: { detail?: MatchCoreDetail }) {
  const { metadata, busy, act } = useMatchReplay(detail);
  const label = replayTooltip(metadata);
  const spinning = busy || metadata.state === "checking" || metadata.state === "downloading";
  return <HoverCard label={label} content={<span>{label}</span>}>
    <button type="button" className="detail-action-button" aria-label={label} title={label}
      disabled={busy || !replayCanAct(metadata)} onClick={() => void act()}>
      {spinning ? <svg className="detail-action-spinner" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6V3L2 8l5 5v-3a7 7 0 1 1-1 6H3A10 10 0 1 0 7 6Z"/><path d="m11 8 6 4-6 4Z"/></svg>}
    </button>
  </HoverCard>;
}
