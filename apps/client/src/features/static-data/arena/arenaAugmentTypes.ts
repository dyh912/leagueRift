export interface ArenaAugmentRaw {
  id?: number | string;
  augmentId?: number | string;
  augmentID?: number | string;
  name?: string;
  nameTRA?: string;
  apiName?: string;
  tooltip?: string;
  description?: string;
  shortDesc?: string;
  longDesc?: string;
  icon?: string;
  iconPath?: string;
  augmentSmallIconPath?: string;
  rarity?: string | number;
  [key: string]: unknown;
}

export interface ArenaAugmentView {
  id: number;
  name: string;
  iconUrl?: string;
  iconPath?: string;
  tooltip?: string;
  rarity?: string;
  raw?: ArenaAugmentRaw;
}

export interface ResolvedArenaAugmentSlot {
  slot: number;
  augmentId: number;
  augment?: ArenaAugmentView;
}
