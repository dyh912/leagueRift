import { useGameData } from "../GameDataStore";
import type { GameDataDisplayProps } from "./gameDataDisplay.types";
import { perkDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay, RichGameDataCard } from "./GameDataDisplay";
import { runeMetrics, runeMetricValue } from "../perks/runeMetrics";
export function PerkDisplay({ id, metadata, density, className, values, styleLabel }: GameDataDisplayProps & { values?: number[]; styleLabel?: string }) {
  const snapshot = useGameData();
  const vm = perkDetailVM(id, metadata, snapshot);
  const metrics = values ? runeMetrics(id, values) : [];
  return <GameDataDisplay vm={vm} density={density} className={className} content={<RichGameDataCard vm={vm} meta={styleLabel ?? vm.styleName}>
    {values && <section className="gd-rich-metrics"><strong>本局效果</strong>{metrics.length ? metrics.map((metric) =>
      <p key={metric.key}>{metric.label}：<b>{runeMetricValue(metric)}</b></p>) : <p>本局未触发可统计效果</p>}</section>}
  </RichGameDataCard>}/>;
}
