import type { ClassicJson } from "./normalizeClassicParticipant";

export interface ClassicBuildActionGroup {
  kind: "purchase-batch" | "action";
  events: ClassicJson[];
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function normalizeClassicBuild(events: ClassicJson[], purchaseGapMs = 30_000): ClassicBuildActionGroup[] {
  const groups: ClassicBuildActionGroup[] = [];
  let purchaseBatch: ClassicJson[] = [];
  let previousPurchaseAt: number | undefined;
  const flushPurchaseBatch = () => {
    if (purchaseBatch.length) groups.push({ kind: "purchase-batch", events: purchaseBatch });
    purchaseBatch = [];
    previousPurchaseAt = undefined;
  };
  for (const event of events) {
    const type = text(event.type);
    const timestamp = number(event.timestamp);
    if (type === "ITEM_PURCHASED") {
      if (previousPurchaseAt !== undefined && timestamp - previousPurchaseAt > purchaseGapMs) flushPurchaseBatch();
      purchaseBatch.push(event);
      previousPurchaseAt = timestamp;
      continue;
    }
    flushPurchaseBatch();
    groups.push({ kind: "action", events: [event] });
  }
  flushPurchaseBatch();
  return groups;
}
