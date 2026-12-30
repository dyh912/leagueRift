import { useGameData } from "../GameDataStore";
import type { GameDataDisplayProps } from "./gameDataDisplay.types";
import { summonerSpellDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay, RichGameDataCard } from "./GameDataDisplay";
export function SummonerSpellDisplay({ id, metadata, density, className }: GameDataDisplayProps) {
  const snapshot = useGameData();
  const vm = summonerSpellDetailVM(id, metadata, snapshot);
  return <GameDataDisplay vm={vm} density={density} className={className} content={<RichGameDataCard vm={vm} meta={<>
    <span>技能 ID {id}</span>
    {vm.cooldowns.length > 0 && <span>冷却时间：<b>{vm.cooldowns.join(" / ")}</b> 秒</span>}
    {vm.summonerLevel !== undefined && <span>召唤师等级 {vm.summonerLevel}</span>}
    {density === "detail" && vm.gameModes.length > 0 && <span>适用模式：{vm.gameModes.join(" / ")}</span>}
  </>}/>}/>;
}
