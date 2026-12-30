import { cdragonPatch } from "../game-data/gameDataVersion";

export function normalizeMapAssets(payload: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return result;
  for (const [mapId, entries] of Object.entries(payload)) {
    if (!/^\d+$/.test(mapId) || !Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (typeof entry?.gameMode !== "string") continue;
      const uri = entry.assets?.["game-select-icon-hover"];
      if (typeof uri !== "string" || !uri.trim()) continue;
      result[`${mapId}_${entry.gameMode.toUpperCase()}`] ??= uri.trim();
    }
  }
  return result;
}

const requests = new Map<string, Promise<Record<string, string>>>();
/** 可选元数据兜底；图片字节加载仍统一走公共 LCU/CDragon 候选地址解析器。 */
export function loadCDragonMapAssets(version?: string): Promise<Record<string, string>> {
  const patch = cdragonPatch(version);
  let request = requests.get(patch);
  if (!request) {
    request = fetch(`https://raw.communitydragon.org/${patch}/plugins/rcp-be-lol-game-data/global/default/v1/map-assets/map-assets.json`)
      .then(async (response) => response.ok ? normalizeMapAssets(await response.json()) : {})
      .catch(() => ({}));
    requests.set(patch, request);
    void request.then((assets) => { if (!Object.keys(assets).length) requests.delete(patch); });
  }
  return request;
}
