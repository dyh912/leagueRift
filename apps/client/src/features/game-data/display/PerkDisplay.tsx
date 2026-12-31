import { useGameData } from "../GameDataStore";
import { GameAssetImage } from "../GameAssetImage";
import type { GameDataDisplayProps } from "./gameDataDisplay.types";
import { perkDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay } from "./GameDataDisplay";
import { RiotGameDataDescription } from "./RiotGameDataDescription";
import { runeMetrics, runeMetricValue } from "../perks/runeMetrics";
import "./PerkDisplay.css";

/** 符文与符文系图标及悬浮详情：严格对齐 League Akari PerkDisplay / PerkstyleDisplay 展示结构。 */
export function PerkDisplay({ id, metadata, density, className, values }: GameDataDisplayProps & { values?: number[]; styleLabel?: string }) {
  const snapshot = useGameData();
  const vm = perkDetailVM(id, metadata, snapshot);
  const metrics = values ? runeMetrics(id, values) : [];
  const tooltipClass = vm.isStyle ? "gd-perk-tooltip gd-perk-tooltip--style" : "gd-perk-tooltip";
  const content = (
    <div
      className={tooltipClass}
      data-game-data-id={vm.id}
      data-missing-reason={vm.missingReason}
      data-game-data-source={import.meta.env.DEV ? vm.source : undefined}
      data-game-data-locale={import.meta.env.DEV ? vm.locale ?? "unknown" : undefined}
      data-game-data-version={import.meta.env.DEV ? vm.gameVersion : undefined}
    >
      <div className="gd-perk-info">
        <GameAssetImage candidates={vm.iconCandidates} className="gd-perk-image" alt=""/>
        <div className="gd-perk-name">{vm.name}</div>
      </div>
      <div className="gd-perk-description">
        <RiotGameDataDescription
          description={vm.description}
          unavailableText={vm.missingReason === "LOCALIZED_METADATA_UNAVAILABLE" ? "暂无中文详细说明" : undefined}
        />
      </div>
      {values && (
        <section className="gd-rich-metrics">
          <strong>本局效果</strong>
          {metrics.length
            ? metrics.map((metric) => <p key={metric.key}>{metric.label}：<b>{runeMetricValue(metric)}</b></p>)
            : <p>本局未触发可统计效果</p>}
        </section>
      )}
    </div>
  );
  return <GameDataDisplay vm={vm} density={density} className={className} content={content}/>;
}
