import { GameAssetImage, type GameAssetImageProps } from "./GameAssetImage";
import { getAugmentIconCandidates, getChampionIconCandidates, getGameDataAssetCandidates, getItemIconCandidates, getPerkIconCandidates, getProfileIconCandidates, getSpellIconCandidates } from "./gameData.assets";
import { useGameData } from "./GameDataStore";

export type LolAssetKind = "champion" | "item" | "spell" | "perk" | "augment" | "profile";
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
  profile: getProfileIconCandidates,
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

/** 召唤师头像图片组件：优先使用本地 LCU 资源，失败时按候选链降级，不渲染破图占位文字。 */
export function ProfileAssetImage({ id, ...props }: Omit<LolAssetImageProps, "kind" | "id"> & { id?: number }) {
  const normalizedId = typeof id === "number" && Number.isFinite(id) && id >= 0 ? Math.trunc(id) : 29;
  return <LolAssetImage {...props} id={normalizedId} kind="profile"/>;
}
