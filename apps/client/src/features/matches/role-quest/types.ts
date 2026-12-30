import type { RoleQuestRewardKind } from "../roleQuestRewardOverrides";

export type { RoleQuestRewardKind } from "../roleQuestRewardOverrides";

/** 战绩装备栏位物品分类 */
export type ItemCategory =
  | "normal"
  | "roleQuestTop"
  | "roleQuestJungle"
  | "roleQuestMid"
  | "roleQuestBot"
  | "roleQuestSupport"
  | "trinket"
  | "boot"
  | "bootUpgrade"
  | "empty"
  | "unknown";

/** 分路任务奖励或装备元数据解析来源 */
export type RoleQuestRewardSource = "client-game-data" | "ddragon" | "override" | "unknown";

/** 静态装备元数据条目 */
export interface ItemDataRecord {
  id?: number;
  name?: string;
  description?: string;
  shortDesc?: string;
  longDesc?: string;
  iconPath?: string;
  price?: number;
  priceTotal?: number;
  from?: number[];
  to?: number[];
  [key: string]: unknown;
}

/** 单个装备栏位展示视图模型 */
export interface ItemSlotViewModel {
  category: ItemCategory;
  itemId: number;
  name: string;
  iconUrl: string;
  slotIndex: number;
  source: RoleQuestRewardSource;
  item?: ItemDataRecord;
  description?: string;
  price?: number;
  priceTotal?: number;
}

/** 分路任务奖励展示视图模型 */
export interface RoleQuestRewardViewModel {
  kind: RoleQuestRewardKind;
  itemId: number;
  name: string;
  iconUrl: string;
  title: string;
  goldText: string;
  rewardLines: string[];
  descriptionHtml: string;
  source: RoleQuestRewardSource;
}

/** 单名参战玩家完整出装与分路奖励展示模型 */
export interface MatchBuildViewModel {
  normalItems: ItemSlotViewModel[];
  trinket: ItemSlotViewModel | null;
  roleQuestReward: RoleQuestRewardViewModel | null;
  roleBoundItem: ItemSlotViewModel | null;
  extraSlots: ItemSlotViewModel[];
}

/** 原始装备槽位输入条目 */
export interface ItemSlotInput {
  itemId: number;
  slotIndex: number;
}

/** 构建单局出装视图模型所需输入参数 */
export interface MatchBuildInput {
  itemIds?: number[];
  itemSlots?: ItemSlotInput[];
  roleBoundItem?: number;
  items?: ReadonlyMap<number, ItemDataRecord>;
  position?: string;
  matchId?: string;
  gameVersion?: string;
  participant?: string;
  source?: string;
  itemDataSource?: Extract<RoleQuestRewardSource, "client-game-data" | "ddragon">;
  logUnresolved?: boolean;
}
