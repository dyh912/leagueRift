import { useGameData } from "../GameDataStore";
import type { GameDataDisplayProps } from "./gameDataDisplay.types";
import { augmentDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay, RichGameDataCard } from "./GameDataDisplay";
export function AugmentDisplay({ id, metadata, density, className }: GameDataDisplayProps) {
  const snapshot = useGameData();
  const vm = augmentDetailVM(id, metadata, snapshot);
  const rarityNames: Record<string,string> = { Silver: "白银", Gold: "黄金", Prismatic: "棱彩", Bronze: "青铜", EventChoice: "事件选择" };
  return <GameDataDisplay vm={vm} density={density} className={[className, vm.rarity ? `rarity-${vm.rarity.toLowerCase()}` : ""].filter(Boolean).join(" ")} content={<RichGameDataCard vm={vm} meta={vm.rarity ? rarityNames[vm.rarity] ?? vm.rarity : undefined}/>}/>;
}
