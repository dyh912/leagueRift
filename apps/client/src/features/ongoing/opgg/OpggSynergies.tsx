import { useState } from "react";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { championName, compactNumber } from "../../../game-data";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggSynergy } from "./opggAssistant.types";

export function OpggSynergies({ synergies, championNames }: { synergies: OpggSynergy[]; championNames?: ReadonlyMap<number, string> }) {
  const [expanded, setExpanded] = useState(false);
  return <section className="opgg-assistant-card opgg-synergy-card">
    <header className="opgg-assistant-card__heading"><h3>最佳搭档</h3>{synergies.length > 5 && <button type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : "查看全部"}</button>}</header>
    {synergies.length ? <div className="opgg-matchup-list">{(expanded ? synergies : synergies.slice(0, 5)).map((entry, index) => <div className="opgg-matchup-row opgg-synergy-row" key={`${entry.championId}-${index}`}>
      <ChampionAssetImage id={entry.championId} alt=""/><strong>{championName(entry.championId, championNames)}</strong>
      <span><b>胜率 {formatOpggPercent(entry.winRate)}</b><small>选择率 {formatOpggPercent(entry.pickRate)} · {compactNumber(entry.play)} 场</small></span>
    </div>)}</div> : <span className="opgg-assistant-muted">暂无足够搭档数据</span>}
  </section>;
}
