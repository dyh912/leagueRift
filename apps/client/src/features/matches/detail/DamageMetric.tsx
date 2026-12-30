import { damageNumber } from "../../../game-data";
import { HoverCard, number, percentNumber, type Json } from "./MatchDetailShared";

export function DamageMetric({ stats, maximum, type }: { stats: Json; maximum: number; type: "dealt" | "taken" }) {
  const dealt = type === "dealt";
  const label = dealt ? "英雄伤害" : "承受伤害";
  const suffix = dealt ? "DamageDealtToChampions" : "DamageTaken";
  const total = number(stats[`total${suffix}`]);
  const parts = ["physical", "magic", "true"] as const;
  const names = dealt ? ["物理伤害", "魔法伤害", "真实伤害"] : ["物理承伤", "魔法承伤", "真实承伤"];
  const ratio = Math.max(0, Math.min(100, total / maximum * 100));
  return <HoverCard label={`${label} ${damageNumber(total)}`} content={<div className="damage-tooltip">
    <dl className="damage-breakdown">
      <div className="damage-total"><dt>{dealt ? "伤害总计" : "承伤总计"}</dt><dd>{damageNumber(total)}</dd></div>
      {parts.map((part, index) => <div key={part}><dt>{names[index]}</dt><dd>{damageNumber(number(stats[`${part}${suffix}`]))}</dd></div>)}
    </dl>
    <span>与本场最高{label}的百分比：{percentNumber(ratio, 2)}</span>
  </div>}>
    <div className={`detail-damage-metric ${type}`} title={label}>
      <strong>{damageNumber(total)}</strong>
      <i className="detail-damage-bar"><b style={{ width: `${ratio}%` }}/></i>
    </div>
  </HoverCard>;
}
