import { useEffect, useSyncExternalStore } from "react";
import { builtinDraftChampions, mergeDraftCatalogue, parseDraftPositions } from "./championCatalogue";
import type { DraftChampion, DraftLane } from "./championCatalogue";

const summaryUrl = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/zh_cn/v1/champion-summary.json";
const positionsUrl = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-champion-statistics/global/default/rcp-fe-lol-champion-statistics.js";
const listeners = new Set<() => void>();
let current: { champions: DraftChampion[]; checking: boolean; error: string } = { champions: builtinDraftChampions, checking: false, error: "" };
let pending: Promise<void> | undefined;
let lastAttempt = 0;
const notify = () => listeners.forEach(listener => listener());
async function read(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("英雄目录更新暂不可用");
    return url === summaryUrl ? await response.json() as unknown : await response.text();
  } finally { clearTimeout(timeout); }
}
export function refreshDraftChampionCatalogue(force = false): Promise<void> {
  if (pending) return pending;
  if (!force && lastAttempt && Date.now() - lastAttempt < 10 * 60_000) return Promise.resolve();
  lastAttempt = Date.now();
  current = { ...current, checking: true }; notify();
  pending = (async () => {
    const [summary, positions] = await Promise.allSettled([read(summaryUrl), read(positionsUrl)]);
    let lanes: Map<number, DraftLane[]> | undefined;
    if (positions.status === "fulfilled" && typeof positions.value === "string") {
      try { lanes = parseDraftPositions(positions.value); } catch { /* Preserve the verified bundled positions. */ }
    }
    const summaryValue = summary.status === "fulfilled" ? summary.value : undefined;
    const summaryComplete = Array.isArray(summaryValue) && summaryValue.filter(entry => entry && typeof entry === "object" && typeof entry.id === "number" && entry.id > 0 && entry.id < 60000 && typeof entry.name === "string" && /[\u3400-\u9fff]/u.test(entry.name) && typeof entry.description === "string" && /[\u3400-\u9fff]/u.test(entry.description)).length >= builtinDraftChampions.length;
    current = {
      champions: mergeDraftCatalogue(summaryValue, lanes), checking: false,
      error: summaryComplete && lanes ? "" : "最新资料暂未完整获取，已保留内置完整英雄目录与分路。",
    };
    notify();
  })().finally(() => { pending = undefined; });
  return pending;
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function useDraftChampionCatalogue() {
  const value = useSyncExternalStore(subscribe, () => current, () => current);
  useEffect(() => { void refreshDraftChampionCatalogue(); }, []);
  return { ...value, retry: () => void refreshDraftChampionCatalogue(true) };
}
