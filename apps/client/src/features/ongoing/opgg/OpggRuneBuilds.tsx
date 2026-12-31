import { useState } from "react";
import { PerkDisplay } from "../../game-data/display/PerkDisplay";
import { formatOpggPercent } from "./opggAssistantModel";
import type { ApplyOpggRuneRequest, OpggRuneBuild } from "./opggAssistant.types";

function RuneIcon({ id }: { id: number }) {
  return <PerkDisplay id={id} className="opgg-build-icon opgg-build-icon--rune"/>;
}

function StatLine({ build }: { build: OpggRuneBuild }) {
  return <div className="opgg-build-stats"><span>胜率 <b>{formatOpggPercent(build.winRate)}</b></span><span>选择率 <b>{formatOpggPercent(build.pickRate)}</b></span><span>{build.play.toLocaleString("zh-CN")} 场</span></div>;
}

function RuneGroup({ label, ids }: { label: string; ids: number[] }) {
  return <div className="opgg-rune-group"><span className="opgg-rune-group__label">{label}</span><div className="opgg-rune-group__icons">
    {ids.map((id, index) => <RuneIcon id={id} key={`${id}-${index}`}/>)}
  </div></div>;
}

export function OpggRuneBuilds({ championId, builds, onApply, applying, disabledReason }: { championId: number; builds: OpggRuneBuild[]; onApply: (request: ApplyOpggRuneRequest) => void; applying?: boolean; disabledReason?: string }) {
  const [expanded, setExpanded] = useState(false);
  return <section className="opgg-assistant-card opgg-build-card"><header className="opgg-assistant-card__heading"><h3>推荐符文</h3>{builds.length > 2 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : `全部 ${builds.length} 套`}</button>}</header>{(expanded ? builds : builds.slice(0, 2)).map((build, index) => <article className="opgg-rune-build" key={`${build.primaryPageId}-${index}`}>
    <div className="opgg-rune-build__pages"><RuneGroup label="主系" ids={build.primaryRuneIds}/><RuneGroup label="副系" ids={build.secondaryRuneIds}/><RuneGroup label="属性" ids={build.statModIds}/></div>
    <div className="opgg-rune-build__footer"><StatLine build={build}/><button type="button" className="opgg-assistant-action" disabled={applying || Boolean(disabledReason)} title={disabledReason} onClick={() => onApply({ championId, primaryStyleId: build.primaryPageId, selectedPerkIds: [...build.primaryRuneIds, ...build.secondaryRuneIds, ...build.statModIds], subStyleId: build.secondaryPageId, pageName: "" })}>{applying ? "应用中…" : "应用符文"}</button></div>
  </article>)}{!builds.length && <span className="opgg-assistant-muted">暂无符文数据</span>}</section>;
}
