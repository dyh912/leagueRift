import { itemIcon, positionName, resolveGameDataAssetUri } from "../../../game-data";
import { roleQuestRewardOverrides, type RoleQuestRewardKind } from "../roleQuestRewardOverrides";
import type {
  ItemCategory,
  ItemDataRecord,
  ItemSlotInput,
  ItemSlotViewModel,
  MatchBuildInput,
  RoleQuestRewardSource,
} from "./types";

/** 常规装备槽位数（0-5） */
export const regularItemSlotCount = 6;
/** 饰品槽位索引 */
export const trinketSlotIndex = 6;
/** 分路绑定奖励起始槽位索引 */
export const roleBoundSlotIndex = 7;
const controlWardItemId = 2055;

const trinketItemIds = new Set([3330, 3340, 3348, 3363, 3364]);
const bootItemIds = new Set([1001, 2422, 3006, 3008, 3009, 3010, 3013, 3020, 3047, 3111, 3117, 3158]);
const bootUpgradeItemIds = new Set([3170, 3171, 3172, 3173, 3174, 3175, 3176]);

const roleQuestKeyword = /上路任务|中路任务|下路任务|打野任务|辅助任务|role\s*quest|quest\s*reward/i;
const bootUpgradeKeyword = /三级鞋|三阶鞋|任务升级鞋|boot\s*upgrade|tier\s*3\s*boots|upgraded\s*boots|强化回城/i;

const unresolvedLogKeys = new Set<string>();

/** 将未知字段安全转为数值 */
export function number(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

/** 将未知字段安全转为文本 */
export function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function normalizePosition(position?: string): string {
  switch (text(position).toUpperCase()) {
    case "MID":
      return "MIDDLE";
    case "BOT":
    case "DUO_CARRY":
      return "BOTTOM";
    case "SUPPORT":
    case "DUO_SUPPORT":
      return "UTILITY";
    default:
      return text(position).toUpperCase();
  }
}

/** 将标准位置字符串映射为分路任务奖励类型 */
export function roleKindFromPosition(position?: string): RoleQuestRewardKind | undefined {
  switch (normalizePosition(position)) {
    case "TOP":
      return "top";
    case "JUNGLE":
      return "jungle";
    case "MIDDLE":
      return "mid";
    case "BOTTOM":
      return "bot";
    case "UTILITY":
      return "support";
    default:
      return undefined;
  }
}

/** 将分路任务奖励类型反向映射为标准位置标识 */
export function positionFromRoleQuestKind(kind: RoleQuestRewardKind): string {
  switch (kind) {
    case "top":
      return "TOP";
    case "jungle":
      return "JUNGLE";
    case "mid":
      return "MIDDLE";
    case "bot":
      return "BOTTOM";
    case "support":
      return "UTILITY";
  }
}

function roleQuestCategory(kind: RoleQuestRewardKind): ItemCategory {
  switch (kind) {
    case "top":
      return "roleQuestTop";
    case "jungle":
      return "roleQuestJungle";
    case "mid":
      return "roleQuestMid";
    case "bot":
      return "roleQuestBot";
    case "support":
      return "roleQuestSupport";
  }
}

/** 从装备分类枚举反推出对应的分路任务奖励类型 */
export function roleQuestKindFromCategory(category: ItemCategory): RoleQuestRewardKind | undefined {
  switch (category) {
    case "roleQuestTop":
      return "top";
    case "roleQuestJungle":
      return "jungle";
    case "roleQuestMid":
      return "mid";
    case "roleQuestBot":
      return "bot";
    case "roleQuestSupport":
      return "support";
    default:
      return undefined;
  }
}

/** 判断装备分类是否属于五路任务奖励类别 */
export function isRoleQuestCategory(category: ItemCategory): boolean {
  return Boolean(roleQuestKindFromCategory(category));
}

/** 构造默认分路任务奖励中文标题 */
export function roleQuestName(kind: RoleQuestRewardKind): string {
  return `${positionName(positionFromRoleQuestKind(kind))}任务奖励`;
}

function metadataIcon(path?: string): string | undefined {
  return path ? resolveGameDataAssetUri(path) : undefined;
}

/** 解析装备展示图标地址 */
export function itemDataIcon(itemId: number, item?: ItemDataRecord): string {
  return metadataIcon(text(item?.iconPath)) || itemIcon(itemId);
}

/** 解析装备详情描述文本 */
export function itemDataDescription(item?: ItemDataRecord): string {
  return text(item?.longDesc) || text(item?.description) || text(item?.shortDesc);
}

function collectSearchValue(value: unknown, depth = 0): string[] {
  if (value == null || depth > 3) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }
  if (Array.isArray(value)) return value.flatMap((item) => collectSearchValue(item, depth + 1));
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) => [
      key,
      ...collectSearchValue(entry, depth + 1),
    ]);
  }
  return [];
}

function itemSearchText(item?: ItemDataRecord): string {
  if (!item) return "";
  const fields = [
    item.name,
    item.description,
    item.shortDesc,
    item.longDesc,
    item.requiredAlly,
    item.requiredChampion,
    item.tags,
    item.specialRecipe,
    item.specialRecipeItem,
    item.maps,
    item.categories,
  ];
  return fields.flatMap((field) => collectSearchValue(field)).join(" ");
}

function roleKindFromText(value: string, fallbackPosition?: string): RoleQuestRewardKind | undefined {
  const normalized = value.toLowerCase();
  if (/上路|top/.test(normalized)) return "top";
  if (/打野|jungle|smite|惩戒|灵兽|宠物|companion|pet/.test(normalized)) return "jungle";
  if (/辅助|support|utility|control\s*ward|控制守卫/.test(normalized)) return "support";
  if (/下路|bottom|bot|carry/.test(normalized)) return "bot";
  if (/中路|middle|mid|三级鞋|三阶鞋|boot\s*upgrade|强化回城/.test(normalized)) return "mid";
  return roleKindFromPosition(fallbackPosition);
}

function roleQuestKindFromItemData(item?: ItemDataRecord, fallbackPosition?: string): RoleQuestRewardKind | undefined {
  const searchText = itemSearchText(item);
  if (!searchText) return undefined;
  if (roleQuestKeyword.test(searchText)) return roleKindFromText(searchText, fallbackPosition);
  const lower = searchText.toLowerCase();
  const hasRewardSignal = /quest|reward|任务|奖励|升级|upgrade/.test(lower);
  if (hasRewardSignal && /smite|jungle|打野|惩戒|灵兽|宠物|companion|pet/.test(lower)) return "jungle";
  if (hasRewardSignal && /control\s*ward|support|辅助|控制守卫/.test(lower)) return "support";
  if (hasRewardSignal && /boot\s*upgrade|tier\s*3\s*boots|三级鞋|三阶鞋|强化回城/.test(lower)) return "mid";
  return undefined;
}

function isBootUpgradeItem(itemId: number, item?: ItemDataRecord): boolean {
  if (bootUpgradeItemIds.has(itemId)) return true;
  return bootUpgradeKeyword.test(itemSearchText(item));
}

function isBootItem(itemId: number, item?: ItemDataRecord): boolean {
  if (bootItemIds.has(itemId) || bootUpgradeItemIds.has(itemId)) return true;
  const searchText = itemSearchText(item).toLowerCase();
  return /\bboots?\b|鞋/.test(searchText);
}

function isTrinketItem(itemId: number, item?: ItemDataRecord): boolean {
  if (trinketItemIds.has(itemId)) return true;
  const searchText = itemSearchText(item).toLowerCase();
  return /trinket|饰品|warding\s*totem|oracle\s*lens|farsight/.test(searchText);
}

function itemCategory(
  itemId: number,
  item: ItemDataRecord | undefined,
  fallbackPosition: string | undefined,
): { category: ItemCategory; source: RoleQuestRewardSource } {
  if (item) {
    const roleKind = roleQuestKindFromItemData(item, fallbackPosition);
    if (roleKind) return { category: roleQuestCategory(roleKind), source: "client-game-data" };
    if (isTrinketItem(itemId, item)) return { category: "trinket", source: "client-game-data" };
    if (isBootUpgradeItem(itemId, item)) return { category: "bootUpgrade", source: "client-game-data" };
    if (isBootItem(itemId, item)) return { category: "boot", source: "client-game-data" };
    return { category: "normal", source: "client-game-data" };
  }

  const override = roleQuestRewardOverrides[itemId];
  if (override) return { category: roleQuestCategory(override.kind), source: "override" };
  if (trinketItemIds.has(itemId)) return { category: "trinket", source: "ddragon" };
  if (bootUpgradeItemIds.has(itemId)) return { category: "bootUpgrade", source: "ddragon" };
  if (bootItemIds.has(itemId)) return { category: "boot", source: "ddragon" };
  return { category: "unknown", source: "unknown" };
}

/** 构造空装备槽位占位对象 */
export function emptySlot(slotIndex: number): ItemSlotViewModel {
  return {
    category: "empty",
    itemId: 0,
    name: "空槽",
    iconUrl: "",
    slotIndex,
    source: "unknown",
  };
}

/** 将单个原始槽位分类并转换为展示视图模型 */
export function buildItemSlot(slot: ItemSlotInput, input: MatchBuildInput): ItemSlotViewModel {
  const itemId = slot.itemId;
  const item = input.items?.get(itemId);
  const { category, source } = itemCategory(itemId, item, input.position);
  const override = roleQuestRewardOverrides[itemId];
  return {
    category,
    itemId,
    name: text(item?.name) || override?.name || (category === "unknown" ? `未知物品 ${itemId}` : `装备 ${itemId}`),
    iconUrl: itemDataIcon(itemId, item),
    slotIndex: slot.slotIndex,
    source,
    item,
    description: itemDataDescription(item) || override?.descriptionHtml,
    price: number(item?.price),
    priceTotal: number(item?.priceTotal),
  };
}

/** 生成槽位去重唯一键 */
export function slotKey(slot?: ItemSlotViewModel | null): string {
  return slot ? `${slot.slotIndex}:${slot.itemId}` : "";
}

/** 判断两个槽位视图是否指向同一装备槽位 */
export function sameSlot(left: ItemSlotViewModel, right?: ItemSlotViewModel | null): boolean {
  if (!right) return false;
  return left.slotIndex === right.slotIndex && left.itemId === right.itemId;
}

/** 在已识别的分路任务槽位中优先匹配与当前分路一致的条目 */
export function preferRoleQuestSlot(
  slots: ItemSlotViewModel[],
  preferredKind?: RoleQuestRewardKind,
): ItemSlotViewModel | undefined {
  const roleQuestSlots = slots.filter((slot) => isRoleQuestCategory(slot.category));
  if (!roleQuestSlots.length) return undefined;
  return roleQuestSlots.find((slot) => roleQuestKindFromCategory(slot.category) === preferredKind) ?? roleQuestSlots[0];
}

/** 解析任务奖励应展示的装备图标槽位（下路优先鞋子、辅助优先真眼） */
export function rewardDisplaySlot(markerSlot: ItemSlotViewModel, slots: ItemSlotViewModel[]): ItemSlotViewModel {
  const kind = roleQuestKindFromCategory(markerSlot.category);
  if (kind === "bot") {
    return slots.find((slot) => slot.category === "boot" || slot.category === "bootUpgrade") ?? markerSlot;
  }
  if (kind === "support") {
    return slots.find((slot) => slot.itemId === controlWardItemId) ?? markerSlot;
  }
  return markerSlot;
}

/** 缺少显式标记槽位时，从额外槽位推断下路/辅助/中路任务奖励槽位 */
export function syntheticRewardDisplaySlot(
  preferredKind: RoleQuestRewardKind | undefined,
  slots: ItemSlotViewModel[],
): ItemSlotViewModel | undefined {
  const extraOrTrinketSlots = slots.filter((slot) => slot.slotIndex >= trinketSlotIndex);
  if (preferredKind === "bot") {
    return extraOrTrinketSlots.find((slot) => slot.category === "boot" || slot.category === "bootUpgrade");
  }
  if (preferredKind === "support") {
    return extraOrTrinketSlots.find((slot) => slot.itemId === controlWardItemId);
  }
  if (preferredKind === "mid") {
    return extraOrTrinketSlots.find((slot) => slot.category === "bootUpgrade");
  }
  return undefined;
}

/** 标准化输入中的常规槽位与 roleBoundItem 槽位列表 */
export function normalizedItemSlots(input: MatchBuildInput): ItemSlotInput[] {
  const roleBoundItemId = number(input.roleBoundItem);
  const slots = [...(input.itemSlots ?? input.itemIds?.map((itemId, slotIndex) => ({ itemId, slotIndex })) ?? [])];
  if (
    roleBoundItemId > 0
    && !slots.some((slot) => number(slot.itemId) === roleBoundItemId && number(slot.slotIndex) >= roleBoundSlotIndex)
  ) {
    slots.push({ itemId: roleBoundItemId, slotIndex: roleBoundSlotIndex });
  }
  return slots
    .map((slot) => ({
      itemId: number(slot.itemId),
      slotIndex: number(slot.slotIndex),
    }))
    .filter((slot) => slot.itemId > 0 && slot.slotIndex >= 0);
}

function hasUsableItemData(input: MatchBuildInput): boolean {
  return Boolean(input.items && input.items.size > 0);
}

/** 针对已知元数据中仍未归类的装备输出一次去重诊断告警 */
export function logUnresolvedItem(slot: ItemSlotViewModel, input: MatchBuildInput): void {
  if (!input.logUnresolved || slot.category !== "unknown" || !hasUsableItemData(input)) return;
  const key = [
    input.matchId || "unknown-match",
    input.participant || "unknown-participant",
    slot.slotIndex,
    slot.itemId,
  ].join(":");
  if (unresolvedLogKeys.has(key)) return;
  unresolvedLogKeys.add(key);
  console.warn([
    "[RoleQuestReward unresolved]",
    `matchId: ${input.matchId || "unknown"}`,
    `gameVersion: ${input.gameVersion || "unknown"}`,
    `participant: ${input.participant || "unknown"}`,
    `position: ${input.position || "unknown"}`,
    `itemId: ${slot.itemId}`,
    `rawItems: ${JSON.stringify(normalizedItemSlots(input).map((item) => item.itemId))}`,
    `source: ${input.source || slot.source || "unknown"}`,
  ].join("\n"));
}
