import { useId, useState, type CSSProperties, type ReactNode } from "react";

const percentage = new Intl.NumberFormat("zh-CN", { style: "percent", maximumFractionDigits: 1 });

export function MatchOverviewWinRate({ wins, losses, children }: { wins: number; losses: number; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const detailId = useId();
  const total = wins + losses;
  if (!total) return null;
  const share = wins / total;
  const winRate = percentage.format(share);
  const gap = Math.min(0.8, share * 100 / 4, (1 - share) * 100 / 4);
  return <div className="match-reference-overview-lead">
    <button type="button" className="match-reference-overview-ring"
      style={{ "--overview-win-rate": `${share * 100}%`, "--overview-ring-gap": `${gap}%` } as CSSProperties}
      aria-label={`胜率 ${winRate}，${expanded ? "收起" : "查看"}胜负分布`} aria-expanded={expanded} aria-controls={detailId}
      onClick={() => setExpanded((value) => !value)}
      onKeyDown={(event) => { if (event.key === "Escape" && expanded) { event.stopPropagation(); setExpanded(false); } }}>
      <span className="match-reference-overview-ring__value"><strong>{winRate}</strong><span>胜率 <i aria-hidden="true"/></span></span>
    </button>
    {children}
    <dl id={detailId} className="match-reference-overview-distribution" hidden={!expanded}>
      <div><dt><i className="match-reference-overview-distribution__win" aria-hidden="true"/>胜场</dt><dd>{wins} 场 <span>{winRate}</span></dd></div>
      <div><dt><i className="match-reference-overview-distribution__loss" aria-hidden="true"/>败场</dt><dd>{losses} 场 <span>{percentage.format(1 - share)}</span></dd></div>
    </dl>
  </div>;
}
