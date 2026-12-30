import { ChampionAbilityDisplay } from "../../game-data/display/ChampionAbilityDisplay";
import type { ChampionAbilitySlot } from "../../game-data/champions/championDetail.types";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggSkillBuild } from "./opggAssistant.types";

const skillLabels = ["Q", "W", "E", "R"];

export function OpggSkillBuilds({ builds, championId }: { builds: OpggSkillBuild[]; championId: number }) {
  const build = builds[0];
  return <section className="opgg-assistant-card opgg-build-card">
    <header className="opgg-assistant-card__heading"><h3>技能加点</h3><span>{build ? `胜率 ${formatOpggPercent(build.winRate)}` : "暂无数据"}</span></header>
    {build ? <>
      <div className="opgg-skill-order"><span>主加顺序</span><strong>{build.ids.map((id) => skillLabels[id - 1] ?? "?").join(" > ")}</strong></div>
      <div className="opgg-skill-levels">{Array.from({ length: 18 }, (_, index) => {
        const slot = skillLabels[build.order[index] - 1];
        return <span key={index}><small>{index + 1}</small><b>{slot ?? "—"}</b>{slot && <ChampionAbilityDisplay className="opgg-skill-ability-icon" championId={championId} slot={slot as ChampionAbilitySlot}/>}</span>;
      })}</div>
      {build.order.length < 18 && <small className="opgg-assistant-muted">未提供的等级以 — 显示</small>}
      <div className="opgg-build-stats"><span>选择率 <b>{formatOpggPercent(build.pickRate)}</b></span><span>{build.play.toLocaleString("zh-CN")} 场</span></div>
    </> : <span className="opgg-assistant-muted">暂无技能加点数据</span>}
  </section>;
}
