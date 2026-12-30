import { getGameDataSnapshot } from "../GameDataStore";
import { requestedGameDataLocale, isLocalizedGameDataEntry } from "../gameDataLocale";
import { numericGameVersion } from "../gameDataVersion";
import { reportGameDataDiagnostic } from "../gameData.diagnostics";
import type { ChampionDetailMetadata, ChampionDetailResult } from "./championDetail.types";

export interface VerifiedChampionDetailProvider {
  /** 必须与真实客户端资源及数据结构已验证的版本保持一致。 */
  verifiedGameVersion: string;
  load(championId: number): Promise<ChampionDetailMetadata>;
}
export function createChampionDetailLoader(provider?: VerifiedChampionDetailProvider, storage?: Storage) {
  const memory = new Map<string, Promise<ChampionDetailResult>>();
  return (championId: number, gameVersion: string | undefined): Promise<ChampionDetailResult> => {
    const version = numericGameVersion(gameVersion) ? gameVersion : undefined;
    const locale = requestedGameDataLocale();
    const key = `leaguerift:champion-detail:v3:${version}:${locale}:${championId}`;
    const missing = (reason: ChampionDetailResult["missingReason"]): ChampionDetailResult => {
      if (reason) reportGameDataDiagnostic(reason, { championId, gameVersion });
      return { missingReason: reason };
    };
    if (!version || !Number.isInteger(championId) || championId <= 0) return Promise.resolve(missing("ABILITY_DETAIL_NOT_LOADED"));
    if (memory.has(key)) return memory.get(key)!;
    const request = (async (): Promise<ChampionDetailResult> => {
      try {
        const raw = storage?.getItem(key);
        const cached = raw ? JSON.parse(raw) as ChampionDetailMetadata : undefined;
        if (cached?.gameVersion === version && isLocalizedGameDataEntry(cached, locale) && cached.source === "lcu" && cached.detail?.championId === championId && Array.isArray(cached.detail.abilities)) return { metadata: cached };
      } catch { /* 损坏的缓存不得阻碍正常的校验请求。 */ }
      if (!provider) return missing("LCU_UNAVAILABLE");
      if (provider.verifiedGameVersion !== version) return missing("VERSION_MISMATCH");
      try {
        const metadata = await provider.load(championId);
        if (!isLocalizedGameDataEntry(metadata, locale)) return missing("LOCALIZED_METADATA_UNAVAILABLE");
        if (metadata.gameVersion !== version) return missing("VERSION_MISMATCH");
        if (metadata.source !== "lcu" || metadata.detail.championId !== championId || !Array.isArray(metadata.detail.abilities)) return missing("METADATA_NOT_FOUND");
        try { storage?.setItem(key, JSON.stringify(metadata)); } catch { /* 可选持久化 */ }
        return { metadata };
      } catch { return missing("LCU_UNAVAILABLE"); }
    })();
    memory.set(key, request);
    // 失败请求允许重试，同版本已成功的详情结果继续去重复用。
    void request.then((result) => { if (!result.metadata) memory.delete(key); });
    return request;
  };
}

// 在候选 LCU 接口与数据结构通过验证前，不挂载任何数据提供方。
// Akari 使用过某条路径并不证明用户当前客户端一定支持该路径。
let loader = createChampionDetailLoader();
export function registerVerifiedChampionDetailProvider(provider: VerifiedChampionDetailProvider): void {
  loader = createChampionDetailLoader(provider, typeof window === "undefined" ? undefined : window.localStorage);
}
export function loadChampionDetail(championId: number): Promise<ChampionDetailResult> {
  return loader(championId, getGameDataSnapshot().version);
}
