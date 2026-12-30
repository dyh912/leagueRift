import {
  defaultRoleQuestRewardLines,
  roleQuestRewardOverrides,
  type RoleQuestRewardKind,
} from "./roleQuestRewardOverrides";
import {
  buildItemSlot,
  emptySlot,
  isRoleQuestCategory,
  itemDataDescription,
  logUnresolvedItem,
  normalizedItemSlots,
  number,
  positionFromRoleQuestKind,
  preferRoleQuestSlot,
  regularItemSlotCount,
  rewardDisplaySlot,
  roleBoundSlotIndex,
  roleKindFromPosition,
  roleQuestKindFromCategory,
  roleQuestName,
  sameSlot,
  slotKey,
  syntheticRewardDisplaySlot,
  text,
  trinketSlotIndex,
} from "./role-quest/classifier";
import type {
  ItemDataRecord,
  ItemSlotViewModel,
  MatchBuildInput,
  MatchBuildViewModel,
  RoleQuestRewardViewModel,
} from "./role-quest/types";

export type {
  ItemCategory,
  ItemDataRecord,
  ItemSlotInput,
  ItemSlotViewModel,
  MatchBuildInput,
  MatchBuildViewModel,
  RoleQuestRewardKind,
  RoleQuestRewardSource,
  RoleQuestRewardViewModel,
} from "./role-quest/types";
export {
  isRoleQuestCategory,
  itemDataDescription,
  itemDataIcon,
  positionFromRoleQuestKind,
  roleQuestKindFromCategory,
} from "./role-quest/classifier";

function buildRewardViewModel(
  markerSlot: ItemSlotViewModel,
  displaySlot: ItemSlotViewModel,
): RoleQuestRewardViewModel | null {
  const kind = roleQuestKindFromCategory(markerSlot.category);
  if (!kind) return null;
  const markerOverride = roleQuestRewardOverrides[markerSlot.itemId];
  const displayOverride = roleQuestRewardOverrides[displaySlot.itemId];
  const item = markerSlot.item ?? displaySlot.item;
  const source = markerSlot.source === "unknown" ? displaySlot.source : markerSlot.source;
  const price = number(item?.priceTotal) || number(item?.price);
  return {
    kind,
    itemId: displaySlot.itemId,
    name: markerOverride?.name || displayOverride?.name || text(item?.name) || roleQuestName(kind),
    iconUrl: displaySlot.iconUrl,
    title: markerOverride?.title || displayOverride?.title || "奖励",
    goldText: markerOverride?.goldText || displayOverride?.goldText || (price > 0 ? `${price} G` : "0 G"),
    rewardLines: markerOverride?.rewardLines || displayOverride?.rewardLines || defaultRoleQuestRewardLines[kind],
    descriptionHtml: itemDataDescription(item) || markerOverride?.descriptionHtml || displayOverride?.descriptionHtml || "",
    source,
  };
}

function buildSyntheticRewardViewModel(
  kind: RoleQuestRewardKind,
  displaySlot: ItemSlotViewModel,
): RoleQuestRewardViewModel {
  const item = displaySlot.item;
  const price = number(item?.priceTotal) || number(item?.price);
  return {
    kind,
    itemId: displaySlot.itemId,
    name: roleQuestName(kind),
    iconUrl: displaySlot.iconUrl,
    title: "奖励",
    goldText: price > 0 ? `${price} G` : "0 G",
    rewardLines: defaultRoleQuestRewardLines[kind],
    descriptionHtml: itemDataDescription(item),
    source: displaySlot.source,
  };
}

/** 根据装备列表中的分路任务物品反推玩家所在分路 */
export function roleQuestPositionFromItems(
  itemIds: number[],
  items?: ReadonlyMap<number, ItemDataRecord>,
  fallbackPosition?: string,
): string | undefined {
  const slots = normalizedItemSlots({ itemIds, items, position: fallbackPosition, logUnresolved: false })
    .map((slot) => buildItemSlot(slot, { items, position: fallbackPosition }));
  const preferredKind = roleKindFromPosition(fallbackPosition);
  const roleQuestSlot = preferRoleQuestSlot(slots, preferredKind);
  const kind = roleQuestSlot ? roleQuestKindFromCategory(roleQuestSlot.category) : undefined;
  return kind ? positionFromRoleQuestKind(kind) : undefined;
}

/** 构建单名参战玩家的常规六格、饰品、分路任务奖励与额外槽位展示模型 */
export function buildMatchBuildViewModel(input: MatchBuildInput): MatchBuildViewModel {
  const classifiedSlots = normalizedItemSlots(input).map((slot) => {
    const viewModel = buildItemSlot(slot, input);
    logUnresolvedItem(viewModel, input);
    return viewModel;
  });
  const preferredKind = roleKindFromPosition(input.position);
  const roleBoundItemId = number(input.roleBoundItem);
  const roleBoundSlot = roleBoundItemId > 0
    ? classifiedSlots.find((slot) => slot.itemId === roleBoundItemId && slot.slotIndex >= roleBoundSlotIndex) ?? null
    : null;
  const roleQuestMarkerSlot = preferRoleQuestSlot(classifiedSlots, preferredKind);
  const syntheticSlot = roleQuestMarkerSlot ? undefined : syntheticRewardDisplaySlot(preferredKind, classifiedSlots);
  const displaySlot = roleQuestMarkerSlot
    ? rewardDisplaySlot(roleQuestMarkerSlot, classifiedSlots)
    : syntheticSlot;
  const roleQuestReward = roleQuestMarkerSlot && displaySlot
    ? buildRewardViewModel(roleQuestMarkerSlot, displaySlot)
    : preferredKind && syntheticSlot
      ? buildSyntheticRewardViewModel(preferredKind, syntheticSlot)
      : null;
  const excludedRoleQuestKeys = new Set([slotKey(roleQuestMarkerSlot), slotKey(displaySlot)].filter(Boolean));
  const roleBoundItem = roleBoundSlot && !excludedRoleQuestKeys.has(slotKey(roleBoundSlot))
    ? roleBoundSlot
    : null;
  const excludedSpecialKeys = new Set([
    ...excludedRoleQuestKeys,
    slotKey(roleBoundSlot),
  ].filter(Boolean));

  const normalItems = Array.from({ length: regularItemSlotCount }, (_, index) => {
    const slot = classifiedSlots.find((item) => item.slotIndex === index);
    if (!slot) return emptySlot(index);
    if (excludedRoleQuestKeys.has(slotKey(slot))) return emptySlot(index);
    if (isRoleQuestCategory(slot.category) || slot.category === "trinket") return emptySlot(index);
    return slot;
  });

  const trinket = classifiedSlots.find((slot) =>
    slot.slotIndex === trinketSlotIndex
    && !sameSlot(slot, roleQuestMarkerSlot)
    && !sameSlot(slot, displaySlot),
  ) ?? null;

  const extraSlots = classifiedSlots.filter((slot) =>
    slot.slotIndex > trinketSlotIndex
    && !excludedSpecialKeys.has(slotKey(slot))
    && !isRoleQuestCategory(slot.category),
  );

  return {
    normalItems,
    trinket,
    roleQuestReward,
    roleBoundItem,
    extraSlots,
  };
}
