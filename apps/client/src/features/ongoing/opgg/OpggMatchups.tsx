import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { useState } from "react";
import { championName, compactNumber } from "../../../game-data";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggMatchup } from "./opggAssistant.types";

function MatchupList({ entries, championNames, onSelectChampion }: { entries: OpggMatchup[]; championNames?: ReadonlyMap<number, string>; onSelectChampion?: (id: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? entries : entries.slice(0, 5);
  return <>
    {visible.length ? <div className="opgg-matchup-list">{visible.map((entry) => <div className="opgg-matchup-row" key={entry.championId}>
      {onSelectChampion ? <button className="opgg-matchup-champion" type="button" onClick={() => onSelectChampion(entry.championId)}>
        <ChampionAssetImage id={entry.championId} alt=""/><strong>{championName(entry.championId, championNames)}</strong>
      </button> : <div className="opgg-matchup-champion"><ChampionAssetImage id={entry.championId} alt=""/><strong>{championName(entry.championId, championNames)}</strong></div>}
      <span><b>{formatOpggPercent(entry.currentChampionWinRate)}</b><small>{compactNumber(entry.games)} 场</small></span>
    </div>)}</div> : <span className="opgg-assistant-muted">暂无足够样本</span>}
    {entries.length > 5 && <button type="button" className="opgg-matchup-expand" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : `查看全部 ${entries.length} 位英雄`}</button>}
  </>;
}

export function OpggMatchups({ difficult, favorable, championNames, onSelectChampion }: { difficult: OpggMatchup[]; favorable: OpggMatchup[]; championNames?: ReadonlyMap<number, string>; onSelectChampion?: (id: number) => void }) {
  const [tab, setTab] = useState<"difficult" | "favorable">(difficult.length ? "difficult" : "favorable");
  return <section className="opgg-assistant-card opgg-matchup-card" data-direction={tab}>
    <header className="opgg-assistant-card__heading"><h3>对线表现</h3><span>当前英雄胜率</span></header>
    <nav className="opgg-matchup-tabs" aria-label="对线关系"><button type="button" aria-pressed={tab === "difficult"} onClick={() => setTab("difficult")}>劣势对线</button><button type="button" aria-pressed={tab === "favorable"} onClick={() => setTab("favorable")}>优势对线</button></nav>
    <MatchupList key={tab} entries={tab === "difficult" ? difficult : favorable} championNames={championNames} onSelectChampion={onSelectChampion}/>
  </section>;
}
