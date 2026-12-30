import type { HeroRankingResult } from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import { heroRankingReasonLabels } from "./heroRanking.types";

export function HeroRankingCard({ results, loading, championNames, expanded, onToggle }: {
  results: HeroRankingResult[]; loading: boolean; championNames?: ReadonlyMap<number, string>;
  expanded: boolean; onToggle: () => void;
}) {
  const available = results.filter((r) => r.status === "available" && r.placements.some((p) => p.rank > 0 && p.rank <= 100));
  const failure = results.find((r) => r.reason)?.reason;
  return <article className="friend-detail-rank friend-detail-hero-ranking">
    <i>✦</i><div>
      <button type="button" className="hero-ranking-toggle" aria-expanded={expanded} onClick={onToggle}>英雄熟练度排名 {expanded ? "▴" : "▾"}</button>
      {expanded && (loading ? <strong>正在查询近期英雄…</strong> : <>
        <div className="friend-detail-hero-ranking-list">{available.map((result) => <div className="friend-detail-hero-ranking-row" key={result.championId}>
          <strong>{championName(result.championId, championNames)}</strong>
          <small>{result.placements.filter((p) => p.rank > 0 && p.rank <= 100).map((p) => `${p.scopeLabel} #${p.rank} · 熟练度 ${p.experience.toLocaleString("zh-CN")}`).join(" · ")}</small>
        </div>)}</div>
        {failure && <small role="status">{heroRankingReasonLabels[failure]}</small>}
        {!available.length && !failure && <small>{results.length ? "暂无前100英雄排名" : "暂无可查询的英雄候选"}</small>}
      </>)}
    </div>
  </article>;
}
