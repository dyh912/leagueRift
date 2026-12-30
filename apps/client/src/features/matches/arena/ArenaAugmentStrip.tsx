import { AugmentDisplay } from "../../game-data/display/AugmentDisplay";
import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { useMemo } from "react";
import { arenaAugmentId } from "../../static-data/arena/arenaAugmentRegistry";
import "./ArenaAugmentStrip.css";

type ArenaAugmentStripSize = "summary" | "detail" | "overview";

function cleanClassName(value?: string): string {
  return value?.trim() ?? "";
}

function normalizeIds(value?: readonly unknown[]): number[] {
  return (value ?? [])
    .map(arenaAugmentId)
    .filter((id): id is number => id !== undefined)
    .slice(0, 6);
}

export function ArenaAugmentStrip({
  augmentIds,
  augments,
  size = "summary",
  className,
  slots,
}: {
  augmentIds?: readonly unknown[];
  augments?: ReadonlyMap<number, unknown>;
  size?: ArenaAugmentStripSize;
  className?: string;
  slots?: number;
}) {
  const ids = useMemo(() => normalizeIds(augmentIds), [augmentIds]);
  const slotCount = Math.min(6, Math.max(ids.length, slots ?? ids.length));
  const slotIds = Array.from({ length: slotCount }, (_, index) => ids[index]);
  if (!slotIds.length) return null;

  const rootClassName = [
    "arena-augment-strip",
    `arena-augment-strip-${size}`,
    size === "summary" ? "augment-stack" : "",
    cleanClassName(className),
  ].filter(Boolean).join(" ");
  const rootStyle = size === "detail"
    ? { gridTemplateColumns: `repeat(${slotIds.length}, 20px)` }
    : undefined;

  return <div className={rootClassName} style={rootStyle} aria-label="斗魂强化">
    {slotIds.map((augmentId, index) => {
      if (augmentId === undefined) {
        return <span
          className="arena-augment-missing arena-augment-placeholder"
          title="未选择斗魂强化"
          aria-hidden="true"
          key={`empty-${index}`}
        />;
      }
      return <AugmentDisplay id={augmentId} metadata={augments?.get(augmentId) as GameDataMetadata | undefined}
        className="arena-augment-icon" key={`${augmentId}-${index}`}/>;
    })}
  </div>;
}
