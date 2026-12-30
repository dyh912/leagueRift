import snapshot from "./data/catalogue.json";

export const draftLanes = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "SUPPORT"] as const;
export type DraftLane = typeof draftLanes[number];
export interface DraftChampion {
  id: number;
  title: string;
  name: string;
  alias: string;
  lanes: DraftLane[];
}
export const draftLaneLabels: Record<DraftLane | "ALL", string> = { ALL: "全部", TOP: "上路", JUNGLE: "打野", MIDDLE: "中路", BOTTOM: "下路", SUPPORT: "辅助" };
export const builtinDraftChampions: DraftChampion[] = snapshot.champions.map(c => ({ ...c, lanes: c.lanes.filter((lane): lane is DraftLane => draftLanes.includes(lane as DraftLane)) }));
const builtinById = new Map(builtinDraftChampions.map(c => [c.id, c]));
export const draftCatalogueVersion = snapshot.version;
export function fullChampionName(champion: Pick<DraftChampion, "name"> & Partial<Pick<DraftChampion, "title">>) {
  return champion.title && champion.title !== champion.name ? `${champion.title} ${champion.name}` : champion.name;
}
export function builtinDraftChampion(id: number) { return builtinById.get(id); }

export function parseDraftPositions(script: string): Map<number, DraftLane[]> {
  const payload = script.match(/\b\w+\.exports=JSON\.parse\('([^']+)'\)/)?.[1];
  if (!payload) throw new Error("英雄分路数据格式发生变化");
  const data: unknown = JSON.parse(payload);
  if (!data || typeof data !== "object") throw new Error("英雄分路数据为空");
  const result = new Map<number, DraftLane[]>();
  for (const lane of draftLanes) {
    const entries = (data as Record<string, unknown>)[lane];
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) continue;
    for (const [key, rate] of Object.entries(entries)) {
      const id = Number(key);
      if (!Number.isSafeInteger(id) || id <= 0 || id >= 60000 || typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) continue;
      result.set(id, [...result.get(id) ?? [], lane]);
    }
  }
  if (result.size < 100) throw new Error("英雄分路数据不完整");
  return result;
}

export function mergeDraftCatalogue(summary: unknown, positions?: Map<number, DraftLane[]>): DraftChampion[] {
  const result = new Map(builtinDraftChampions.map(c => [c.id, { ...c, lanes: positions?.get(c.id) ?? c.lanes }]));
  if (!Array.isArray(summary)) return [...result.values()];
  for (const entry of summary) {
    if (!entry || typeof entry !== "object") continue;
    const c = entry as Record<string, unknown>, id = Number(c.id);
    // 摘要数据混杂了当前英雄与其他模式/历史变体；
    // 只有经校验的官方名册可以新增 ID，远端数据仅用于更新其元数据。
    if (!builtinById.has(id) || !Number.isSafeInteger(id) || id <= 0 || id >= 60000 || typeof c.name !== "string" || !/[\u3400-\u9fff]/u.test(c.name) || typeof c.description !== "string" || !/[\u3400-\u9fff]/u.test(c.description) || typeof c.alias !== "string" || !/^[A-Za-z][A-Za-z0-9]*$/.test(c.alias)) continue;
    result.set(id, { id, title: c.name.trim(), name: c.description.trim(), alias: c.alias, lanes: positions?.get(id) ?? result.get(id)?.lanes ?? [] });
  }
  return [...result.values()].sort((a, b) => a.id - b.id);
}

export function filterDraftChampions(champions: DraftChampion[], lane: DraftLane | "ALL", search: string) {
  const keyword = search.trim().toLocaleLowerCase();
  return champions.filter(c => (lane === "ALL" || c.lanes.includes(lane)) && (!keyword || `${fullChampionName(c)} ${c.alias} ${c.id}`.toLocaleLowerCase().includes(keyword)));
}
