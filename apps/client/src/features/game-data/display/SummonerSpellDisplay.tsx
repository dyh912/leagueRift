import { useGameData } from "../GameDataStore";
import type { GameDataDisplayProps } from "./gameDataDisplay.types";
import { summonerSpellDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay } from "./GameDataDisplay";
import { RiotGameDataDescription } from "./RiotGameDataDescription";
import "./SummonerSpellDisplay.css";

/** 召唤师技能图标与悬浮详情：严格对齐 League Akari SummonerSpellDisplay 展示结构。 */
export function SummonerSpellDisplay({ id, metadata, density, className }: GameDataDisplayProps) {
  const snapshot = useGameData();
  const vm = summonerSpellDetailVM(id, metadata, snapshot);
  const content = (
    <div
      className="gd-spell-tooltip"
      data-game-data-id={vm.id}
      data-missing-reason={vm.missingReason}
      data-game-data-source={import.meta.env.DEV ? vm.source : undefined}
      data-game-data-locale={import.meta.env.DEV ? vm.locale ?? "unknown" : undefined}
      data-game-data-version={import.meta.env.DEV ? vm.gameVersion : undefined}
    >
      <div className="gd-spell-name">{vm.name}</div>
      {vm.cooldowns.length > 0 && (
        <div className="gd-spell-cooldown">冷却时间：{vm.cooldowns.join(" / ")} 秒</div>
      )}
      {vm.summonerLevel !== undefined && (
        <div className="gd-spell-level">等级需求：{vm.summonerLevel}</div>
      )}
      <div className="gd-spell-description">
        <RiotGameDataDescription
          description={vm.description}
          unavailableText={vm.missingReason === "LOCALIZED_METADATA_UNAVAILABLE" ? "暂无中文详细说明" : undefined}
        />
      </div>
    </div>
  );
  return <GameDataDisplay vm={vm} density={density} className={className} content={content}/>;
}
