import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { useGameData } from "../GameDataStore";
import { getPerkStyle } from "../gameData.selectors";
import { GameDataRichTooltip } from "./GameDataRichTooltip";
import { PerkDisplay } from "./PerkDisplay";

export function RunePageSummaryPopover({ perkIds = [], primaryStyleId, subStyleId, perks }: {
  perkIds?: readonly number[]; primaryStyleId?: number; subStyleId?: number; perks?: ReadonlyMap<number, GameDataMetadata>;
}) {
  const snapshot = useGameData();
  const ids = perkIds.filter((id) => id > 0);
  const shardIds = ids.filter((id) => id >= 5000 && id < 6000);
  const normal = ids.filter((id) => !shardIds.includes(id));
  const primary = getPerkStyle(primaryStyleId, snapshot);
  const secondary = getPerkStyle(subStyleId, snapshot);
  const belongs = (style: GameDataMetadata | undefined, id: number) => Array.isArray(style?.slots) && style.slots.some((slot) => {
    const value = slot as { perks?: unknown };
    return Array.isArray(value?.perks) && value.perks.includes(id);
  });
  const sections = [
    { label: `主系：${primary?.name ?? primaryStyleId ?? "未知"}`, ids: normal.filter((id) => belongs(primary, id)) },
    { label: `副系：${secondary?.name ?? subStyleId ?? "未知"}`, ids: normal.filter((id) => belongs(secondary, id)) },
    { label: "已选择符文", ids: normal.filter((id) => !belongs(primary, id) && !belongs(secondary, id)) },
    { label: "属性碎片", ids: shardIds },
  ];
  const primarySlots = Array.isArray(primary?.slots) ? primary.slots as Array<{ type?: string; perks?: number[] }> : [];
  const keystoneSlot = primarySlots.find((slot) => {
    const type = (slot as { type?: string }).type?.toLowerCase();
    return type === "kkeystone" || type === "keystone";
  }) ?? primarySlots[0];
  const keystoneIds = keystoneSlot?.perks ?? [];
  const primaryKeystoneId = normal.find((id) => keystoneIds.includes(id));
  const summaryIds = [primaryKeystoneId, subStyleId].filter((id): id is number => Boolean(id));
  if (!summaryIds.length) return null;
  return <GameDataRichTooltip className="gd-rich-rune-summary" tooltipClassName="gd-rich-rune-page-tooltip" label="查看完整符文页" content={<div className="gd-rich-rune-page">
    {sections.filter((section) => section.ids.length).map((section) => <section key={section.label}>
      <strong>{section.label}</strong><div>{section.ids.map((id, index) =>
        <PerkDisplay id={id} metadata={perks?.get(id)} density="detail" key={`${id}-${index}`}/>)}</div>
    </section>)}
    {!ids.length && <span>该场未返回完整符文页。</span>}
  </div>}>{summaryIds.map((id, index) => <PerkDisplay id={id} metadata={perks?.get(id)} density="compact" key={`${id}-${index}`}/>)}</GameDataRichTooltip>;
}
