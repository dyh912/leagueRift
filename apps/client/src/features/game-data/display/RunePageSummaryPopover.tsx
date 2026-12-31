import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { useGameData } from "../GameDataStore";
import { getPerkStyle } from "../gameData.selectors";
import { PerkDisplay } from "./PerkDisplay";

/**
 * 战绩卡片与对局详情行中的双符文槽（基石符文 + 副系符文系）。
 * 对齐 League Akari 行为：两个图标分别独立悬浮展示单个符文/符文系说明，不再合并弹出整页符文列表。
 */
export function RunePageSummaryPopover({ perkIds = [], primaryStyleId, subStyleId, perks }: {
  perkIds?: readonly number[]; primaryStyleId?: number; subStyleId?: number; perks?: ReadonlyMap<number, GameDataMetadata>;
}) {
  const snapshot = useGameData();
  const ids = perkIds.filter((id) => id > 0);
  const normal = ids.filter((id) => !(id >= 5000 && id < 6000));
  const primary = getPerkStyle(primaryStyleId, snapshot);
  const primarySlots = Array.isArray(primary?.slots) ? primary.slots as Array<{ type?: string; perks?: number[] }> : [];
  const keystoneSlot = primarySlots.find((slot) => {
    const type = (slot as { type?: string }).type?.toLowerCase();
    return type === "kkeystone" || type === "keystone";
  }) ?? primarySlots[0];
  const keystoneIds = keystoneSlot?.perks ?? [];
  const primaryKeystoneId = keystoneIds.length
    ? normal.find((id) => keystoneIds.includes(id))
    : normal[0];
  const summaryIds = [primaryKeystoneId, subStyleId].filter((id): id is number => Boolean(id));
  if (!summaryIds.length) return null;
  return <>
    {summaryIds.map((id, index) => <PerkDisplay id={id} metadata={perks?.get(id)} key={`${id}-${index}`}/>)}
  </>;
}
