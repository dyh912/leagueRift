import { damageNumber } from "../../../game-data";
const percentNumber = (value: number) => `${Math.trunc(Number.isFinite(value) ? value : 0)}%`;

export type RuneMetricFormat = "number" | "percent" | "seconds";

export type RuneMetricDefinition = {
  slot: 0 | 1 | 2;
  label: string;
  format?: RuneMetricFormat;
  highlight?: boolean;
  showZero?: boolean;
};

export type RuneMetric = Omit<RuneMetricDefinition, "slot" | "showZero"> & {
  key: string;
  value: number;
};

export const runeMetricDefinitions: Record<number, RuneMetricDefinition[]> = {
  8005: [{ slot: 0, label: "额外伤害总和" }, { slot: 1, label: "易损触发次数" }],
  8008: [{ slot: 0, label: "激活时间", format: "seconds" }, { slot: 1, label: "攻击次数" }],
  8009: [{ slot: 0, label: "法力回复总和" }, { slot: 1, label: "能量回复总和" }],
  8010: [{ slot: 0, label: "叠满持续时间", format: "seconds" }, { slot: 1, label: "治疗总和" }],
  8014: [{ slot: 0, label: "额外伤害总和" }],
  8017: [{ slot: 0, label: "额外伤害总和" }],
  8021: [{ slot: 0, label: "治疗总和" }, { slot: 1, label: "移动速度触发次数" }],
  8299: [{ slot: 0, label: "额外伤害总和" }],
  9101: [{ slot: 0, label: "治疗总和" }],
  9103: [{ slot: 0, label: "传说层数" }, { slot: 1, label: "生命偷取提升" }],
  9104: [{ slot: 0, label: "传说层数" }, { slot: 1, label: "攻击速度提升" }],
  9105: [{ slot: 0, label: "传说层数" }, { slot: 1, label: "技能急速提升" }],
  9111: [{ slot: 0, label: "治疗总和" }, { slot: 1, label: "获得金币" }],

  8105: [{ slot: 1, label: "总层数" }, { slot: 0, label: "移动速度提升", highlight: true }],
  8106: [{ slot: 0, label: "总层数" }, { slot: 1, label: "终极技能急速提升", highlight: true }],
  8112: [{ slot: 0, label: "造成的伤害总和" }],
  8120: [{ slot: 0, label: "幽灵魄罗生成数" }, { slot: 1, label: "自适应属性加成" }],
  8126: [{ slot: 0, label: "真实伤害总和" }],
  8128: [{ slot: 0, label: "造成的伤害总和" }, { slot: 1, label: "收割的灵魂数总和" }],
  8135: [{ slot: 0, label: "获得金币" }, { slot: 1, label: "赏金猎人层数" }],
  8136: [{ slot: 0, label: "守卫生成数" }, { slot: 1, label: "自适应属性加成" }],
  8138: [{ slot: 0, label: "已收集的纪念品" }],
  8139: [{ slot: 0, label: "治疗总和" }],
  8143: [{ slot: 0, label: "额外伤害" }],
  9923: [{ slot: 0, label: "触发次数" }, { slot: 1, label: "命中次数" }],

  8210: [{ slot: 0, label: "技能急速提升" }, { slot: 1, label: "冷却缩减返还", format: "seconds" }],
  8214: [{ slot: 0, label: "造成的伤害总和" }, { slot: 1, label: "护盾总和" }],
  8226: [{ slot: 0, label: "最大法力值提升" }, { slot: 1, label: "法力回复总和" }],
  8229: [{ slot: 0, label: "造成的伤害总和" }],
  8230: [{ slot: 0, label: "触发次数" }, { slot: 1, label: "加速持续时间", format: "seconds" }],
  8232: [{ slot: 0, label: "在河道中的时间", format: "seconds" }],
  8233: [{ slot: 0, label: "额外伤害总和" }],
  8234: [{ slot: 0, label: "移动速度提升", highlight: true }],
  8236: [{ slot: 0, label: "自适应属性总和" }],
  8237: [{ slot: 0, label: "造成的伤害总和" }],
  8275: [{ slot: 0, label: "加速持续时间", format: "seconds" }],

  8401: [{ slot: 0, label: "额外伤害总和" }],
  8410: [{ slot: 0, label: "处在加速状态的时间", format: "seconds" }],
  8429: [{ slot: 0, label: "激活的游戏时间占比", format: "percent" }, { slot: 1, label: "总护甲加成" }, { slot: 2, label: "总魔抗加成" }],
  8437: [{ slot: 0, label: "伤害总和" }, { slot: 1, label: "治疗总和" }],
  8439: [{ slot: 0, label: "造成的伤害总和" }, { slot: 1, label: "减免伤害总和" }],
  8444: [{ slot: 0, label: "治疗总和" }],
  8446: [{ slot: 0, label: "额外伤害总和" }],
  8451: [{ slot: 0, label: "额外最大生命值总和" }],
  8453: [{ slot: 0, label: "额外治疗总和" }, { slot: 1, label: "额外护盾总和" }],
  8463: [{ slot: 0, label: "队友治疗总和" }],
  8465: [{ slot: 0, label: "护盾总和" }, { slot: 1, label: "触发次数" }],
  8473: [{ slot: 0, label: "格挡伤害总和" }],

  8304: [{ slot: 0, label: "提前获得鞋子的时间", format: "seconds" }],
  8306: [{ slot: 0, label: "海克斯闪现次数" }],
  8313: [{ slot: 0, label: "药剂使用次数" }],
  8316: [{ slot: 0, label: "不同属性数量" }, { slot: 1, label: "自适应属性加成" }],
  8321: [{ slot: 0, label: "已获得金币" }],
  8345: [{ slot: 0, label: "饼干使用数量" }, { slot: 1, label: "回复生命值总和" }, { slot: 2, label: "回复法力值总和" }],
  8351: [{ slot: 0, label: "减速持续时间", format: "seconds" }, { slot: 1, label: "减免伤害总和" }],
  8352: [{ slot: 0, label: "额外回复总和" }],
  8360: [{ slot: 0, label: "召唤师技能更换次数" }],
  8369: [{ slot: 0, label: "额外伤害总和" }, { slot: 1, label: "获得金币" }],
};

export function runeMetrics(perkId: number, values: number[]): RuneMetric[] {
  const definitions = runeMetricDefinitions[perkId];
  if (definitions) {
    return definitions
      .map((definition) => ({
        key: `${perkId}-${definition.slot}`,
        label: definition.label,
        value: values[definition.slot] ?? 0,
        format: definition.format,
        highlight: definition.highlight,
        showZero: definition.showZero,
      }))
      .filter((metric) => metric.value !== 0 || metric.showZero)
      .map((metric) => {
        const { showZero, ...rest } = metric;
        void showZero;
        return rest;
      });
  }
  return values
    .map((value, index) => ({
      key: `${perkId}-fallback-${index}`,
      label: `官方结算值 ${index + 1}`,
      value,
    }))
    .filter((metric) => metric.value !== 0);
}

export function runeMetricValue(metric: RuneMetric): string {
  if (metric.format === "percent") return percentNumber(metric.value);
  if (metric.format === "seconds") return `${damageNumber(metric.value)} 秒`;
  return damageNumber(metric.value);
}
