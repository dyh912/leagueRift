import { PerkDisplay } from "../../game-data/display/PerkDisplay";
import { formatOpggPercent } from "./opggAssistantModel";
import type { ApplyOpggRuneRequest, OpggRuneBuild } from "./opggAssistant.types";

function RuneIcon({ id }: { id: number }) {
  return <PerkDisplay id={id} className="opgg-build-icon opgg-build-icon--rune"/>;
}

function StatLine({ build }: { build: OpggRuneBuild }) {
  return <div className="opgg-build-stats"><span>胜率 <b>{formatOpggPercent(build.winRate)}</b></span><span>选择率 <b>{formatOpggPercent(build.pickRate)}</b></span><span>{build.play.toLocaleString("zh-CN")} 场</span></div>;
}

export function OpggRuneBuilds({ championId, builds, onApply, applying, disabledReason }: { championId: number; builds: OpggRuneBuild[]; onApply: (request: ApplyOpggRuneRequest) => void; applying?: boolean; disabledReason?: string }) {
  return <section className="opgg-assistant-card opgg-build-card"><header className="opgg-assistant-card__heading"><h3>推荐符文</h3><span>Top {Math.min(2, builds.length)}</span></header>{builds.slice(0, 2).map((build, index) => <article className="opgg-rune-build" key={`${build.primaryPageId}-${index}`}>
    <div className="opgg-rune-build__pages"><div><span>主系</span>{build.primaryRuneIds.map((id) => <RuneIcon id={id} key={id}/>)}</div><div><span>副系</span>{build.secondaryRuneIds.map((id) => <RuneIcon id={id} key={id}/>)}</div><div><span>属性</span>{build.statModIds.map((id) => <RuneIcon id={id} key={id}/>)}</div></div>
    <StatLine build={build}/><button type="button" className="opgg-assistant-action" disabled={applying || Boolean(disabledReason)} title={disabledReason} onClick={() => onApply({ championId, primaryStyleId: build.primaryPageId, selectedPerkIds: [...build.primaryRuneIds, ...build.secondaryRuneIds, ...build.statModIds], subStyleId: build.secondaryPageId, pageName: "" })}>{applying ? "应用中…" : "应用符文"}</button>
  </article>)}{!builds.length && <span className="opgg-assistant-muted">暂无符文数据</span>}</section>;
}
