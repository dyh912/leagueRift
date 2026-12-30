import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { useState } from "react";
import { championName, compactNumber } from "../../../game-data";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggMatchup } from "./opggAssistant.types";

function MatchupList({ title, entries, championNames }: { title: string; entries: OpggMatchup[]; championNames?: ReadonlyMap<number, string> }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? entries : entries.slice(0, 5);
  return <section className="opgg-assistant-card opgg-matchup-card">
    <header className="opgg-assistant-card__heading"><h3>{title}</h3>{entries.length > 5 && <button type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : "查看全部"}</button>}</header>
    {visible.length ? <div className="opgg-matchup-list">{visible.map((entry) => <div className="opgg-matchup-row" key={entry.championId}>
      <ChampionAssetImage id={entry.championId} alt=""/>
      <strong>{championName(entry.championId, championNames)}</strong>
      <span><b>{formatOpggPercent(entry.currentChampionWinRate)}</b><small>{compactNumber(entry.games)} 场</small></span>
    </div>)}</div> : <span className="opgg-assistant-muted">暂无足够样本</span>}
  </section>;
}

export function OpggMatchups({ difficult, favorable, championNames }: { difficult: OpggMatchup[]; favorable: OpggMatchup[]; championNames?: ReadonlyMap<number, string> }) {
  const [tab, setTab] = useState<"difficult" | "favorable">("difficult");
  return <div className="opgg-matchup-grid">
    <nav className="opgg-matchup-tabs" aria-label="对线关系"><button type="button" aria-pressed={tab === "difficult"} onClick={() => setTab("difficult")}>劣势对线</button><button type="button" aria-pressed={tab === "favorable"} onClick={() => setTab("favorable")}>优势对线</button></nav>
    <MatchupList key={tab} title={tab === "difficult" ? "劣势对线" : "优势对线"} entries={tab === "difficult" ? difficult : favorable} championNames={championNames}/>
  </div>;
}
