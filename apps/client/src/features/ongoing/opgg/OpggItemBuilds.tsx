import { ItemDisplay } from "../../game-data/display/ItemDisplay";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggChampionAssistantVM, OpggItemBuild } from "./opggAssistant.types";
import type { OpggApplyStatus } from "./useOpggApply";

function ItemGroup({ title, builds }: { title: string; builds: OpggItemBuild[] }) {
  if (!builds.length) return null;
  return <div className="opgg-item-group"><h4>{title}</h4>{builds.slice(0, 2).map((build, index) => <div className="opgg-item-build" key={`${build.ids.join("-")}-${index}`}>
    <div className="opgg-item-build__icons">{[...new Set(build.ids)].map((id) => <ItemDisplay id={id} className="opgg-build-icon" key={id}/>)}</div>
    <div className="opgg-build-stats"><span>胜率 <b>{formatOpggPercent(build.winRate)}</b></span><span>选择率 <b>{formatOpggPercent(build.pickRate)}</b></span><span>{build.play.toLocaleString("zh-CN")} 场</span></div>
  </div>)}</div>;
}

export function OpggItemBuilds({ items, status = "idle", onApply, disabledReason }: {
  items: OpggChampionAssistantVM["items"]; status?: OpggApplyStatus; onApply?: () => void; disabledReason?: string;
}) {
  if (!Object.values(items).some((builds) => builds.length)) return null;
  const labels = { idle: "导入装备方案", applying: "导入中…", applied: "已导入", failed: "失败 · 重试导入" };
  return <section className="opgg-assistant-card opgg-assistant-wide">
    <header className="opgg-assistant-card__heading"><h3>推荐装备</h3><button className="opgg-assistant-action" type="button" disabled={!onApply || status === "applying" || Boolean(disabledReason)} title={disabledReason} onClick={onApply}>{labels[status]}</button></header>
    <div className="opgg-item-grid">
      <ItemGroup title="起始装备" builds={items.starter}/><ItemGroup title="鞋子" builds={items.boots}/>
      <ItemGroup title="棱彩装备" builds={items.prismatic ?? []}/><ItemGroup title="核心装备" builds={items.core}/><ItemGroup title="后续装备" builds={items.last}/>
    </div>
  </section>;
}
