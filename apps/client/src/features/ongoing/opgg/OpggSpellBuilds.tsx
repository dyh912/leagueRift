import { SummonerSpellDisplay } from "../../game-data/display/SummonerSpellDisplay";
import { summonerSpellDetailVM } from "../../game-data/display/gameDataDisplay.vm";
import { useGameData } from "../../game-data/GameDataStore";
import { formatOpggPercent } from "./opggAssistantModel";
import type { ApplyOpggSummonerSpellsRequest, OpggSpellBuild } from "./opggAssistant.types";

export function OpggSpellBuilds({ builds, onApply, applying, disabledReason, flashPosition }: { builds: OpggSpellBuild[]; onApply: (request: ApplyOpggSummonerSpellsRequest) => void; applying?: boolean; disabledReason?: string; flashPosition: "auto" | "d" | "f" }) {
  const data = useGameData();
  return <section className="opgg-assistant-card opgg-build-card"><header className="opgg-assistant-card__heading"><h3>召唤师技能</h3><span>推荐组合</span></header>{builds.slice(0, 2).map((build, index) => <article className="opgg-spell-build" key={`${build.ids.join("-")}-${index}`}>
    <div className="opgg-spell-build__icons">{build.ids.map((id) => <SummonerSpellDisplay id={id} className="opgg-build-icon" key={id}/>)}</div><div className="opgg-spell-build__names">{build.ids.map((id) => summonerSpellDetailVM(id, undefined, data).name).join(" · ")}</div><div className="opgg-build-stats"><span>胜率 <b>{formatOpggPercent(build.winRate)}</b></span><span>选择率 <b>{formatOpggPercent(build.pickRate)}</b></span><span>{build.play.toLocaleString("zh-CN")} 场</span></div><button type="button" className="opgg-assistant-action" disabled={applying || Boolean(disabledReason)} title={disabledReason} onClick={() => onApply({ spellIds: [build.ids[0], build.ids[1]], flashPosition })}>{applying ? "应用中…" : "应用"}</button>
  </article>)}{!builds.length && <span className="opgg-assistant-muted">暂无召唤师技能数据</span>}</section>;
}
