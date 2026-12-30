import type { MatchHighlightTag, MatchHighlightTagKind, MatchHighlightTagView, MatchHighlightTagTone } from "./matchHighlightTags.types";

type RankedKind = "damage" | "taken" | "heal" | "tower" | "shield" | "gold" | "damage-gold" | "kills" | "kp" | "cc";
const ranked: Record<RankedKind, { label: string; tone: MatchHighlightTagTone; measure: string }> = {
  damage: { label: "伤害", tone: "red", measure: "伤害" },
  taken: { label: "承伤", tone: "slate", measure: "承受伤害" },
  heal: { label: "治疗", tone: "emerald", measure: "治疗量" },
  tower: { label: "拆塔", tone: "stone", measure: "对塔伤害" },
  shield: { label: "护盾", tone: "sky", measure: "护盾量" },
  gold: { label: "金币", tone: "amber", measure: "金币" },
  "damage-gold": { label: "伤转率", tone: "lime", measure: "伤转率" },
  kills: { label: "击杀", tone: "violet", measure: "击杀" },
  kp: { label: "参团", tone: "cyan", measure: "参团率" },
  cc: { label: "控制", tone: "fuchsia", measure: "控制时长" },
};
const countLabel = (label: string, count?: number) => count === undefined || count === 1
  ? label : `${label}×${Math.round(count)}`;
const numberText = (value?: number) => Math.round(value ?? 0).toLocaleString("en-US");
const rateText = (value?: number) => (value ?? 0).toFixed(2);

export function describeMatchHighlightTag(tag: MatchHighlightTag): MatchHighlightTagView {
  const kind = tag.kind;
  if (["penta", "quadra", "triple", "double"].includes(kind)) {
    const label = ({ penta: "五杀", quadra: "四杀", triple: "三杀", double: "双杀" } as Record<string, string>)[kind];
    return { label: countLabel(label, tag.count), content: `${label} ${numberText(tag.count)} 次`, tone: "rose", best: false };
  }
  if (kind.endsWith("-best") || kind.endsWith("-team")) {
    const base = kind.replace(/-(best|team)$/, "") as RankedKind;
    const config = ranked[base];
    if (config) {
      const best = kind.endsWith("-best");
      const label = `${best ? "★" : ""}${config.label}`;
      let content: string;
      if (base === "damage-gold") content = `${best ? "最高" : "队伍最高"}伤转率：${rateText(tag.rate)}%`;
      else if (base === "kp") content = `${best ? "全场最高" : "队伍最高"}参团率：${rateText(tag.rate)}%`;
      else if (base === "kills" || base === "cc") content = `${best ? "全场最高" : "队伍最高"}${config.measure}：${numberText(tag.value)}`;
      else content = `${best ? "全场最高" : "队伍最高"}${config.measure}：${numberText(tag.value)}，占队伍${config.measure}的 ${rateText(tag.rate)}%`;
      return { label, content, tone: config.tone, best };
    }
  }
  const custom: Partial<Record<MatchHighlightTagKind, MatchHighlightTagView>> = {
    solo: { label: countLabel("单杀", tag.count), content: `完成单杀 ${numberText(tag.count)} 次`, tone: "indigo", best: false },
    "cs-best": { label: "★补兵", content: `全场最高补兵：${numberText(tag.value)}`, tone: "orange", best: true },
    "cs-advantage": { label: countLabel("压刀", tag.value), content: `同路补刀压制对手最多 ${numberText(tag.value)} 个`, tone: "amber", best: false },
    "knock-up": { label: countLabel("好钩", tag.count), content: `将敌人击退或拉入队伍并完成击杀 ${numberText(tag.count)} 次`, tone: "purple", best: false },
    "tower-dive": { label: countLabel("越塔", tag.count), content: `敌方防御塔附近击杀 ${numberText(tag.count)} 次`, tone: "rose", best: false },
    "under-tower": { label: countLabel("塔之子", tag.count), content: `己方防御塔下击杀 ${numberText(tag.count)} 次`, tone: "stone", best: false },
  };
  return custom[kind] ?? { label: kind, tone: "slate", best: false };
}

export function sortedMatchHighlightTags(tags: readonly MatchHighlightTag[] | undefined): MatchHighlightTag[] {
  return [...(tags ?? [])].filter((tag) => tag && typeof tag.priority === "number" && Number.isFinite(tag.priority))
    .sort((a, b) => b.priority - a.priority);
}
