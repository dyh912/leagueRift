import { GameAssetImage, type GameAssetImageProps } from "./GameAssetImage";
import { getAugmentIconCandidates, getChampionIconCandidates, getGameDataAssetCandidates, getItemIconCandidates, getPerkIconCandidates, getSpellIconCandidates } from "./gameData.assets";
import { useGameData } from "./GameDataStore";

export type LolAssetKind = "champion" | "item" | "spell" | "perk" | "augment";
export type LolAssetImageProps = Omit<GameAssetImageProps, "candidates" | "id"> & {
  kind: LolAssetKind;
  id: number;
  metadataIcon?: string;
  iconPath?: string;
};

const candidatesFor = {
  champion: getChampionIconCandidates,
  item: getItemIconCandidates,
  spell: getSpellIconCandidates,
  perk: getPerkIconCandidates,
  augment: getAugmentIconCandidates,
};

/** 供所有英雄联盟资源消费方共用的候选地址解析器，随注册表填充自动更新。 */
export function LolAssetImage({ kind, id, metadataIcon, iconPath, ...props }: LolAssetImageProps) {
  useGameData();
  return <GameAssetImage {...props} candidates={[
    ...getGameDataAssetCandidates(metadataIcon),
    ...getGameDataAssetCandidates(iconPath),
    ...candidatesFor[kind](id),
  ]}/>;
}

export function ChampionAssetImage(props: Omit<LolAssetImageProps, "kind">) {
  return <LolAssetImage {...props} kind="champion"/>;
}
