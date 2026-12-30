import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PlayerAssetSummary,
  PlayerAssetSummaryResult,
  PlayerAssetsErrorCode,
  PlayerAssetsStatus,
} from "@leaguerift/game-bridge";
import { getPlayerAssetSummary } from "../../bridge";
import { resolvePlayerAssetServerId } from "./playerAssetPlatform";

export const playerAssetsTtlMs = 15 * 60 * 1000;

export type PlayerAssetsViewState = {
  summary?: PlayerAssetSummary;
  status: PlayerAssetsStatus;
  errorCode?: PlayerAssetsErrorCode;
};

type CachedAssets = {
  result: PlayerAssetSummaryResult;
  fetchedAt: number;
};

const cache = new Map<string, CachedAssets>();

function assetKey(puuid: string, sgpServerId: string): string {
  return `player-assets:${sgpServerId.toUpperCase()}:${puuid}`;
}

export async function loadPlayerAssets(
  puuid: string,
  sgpServerId: string,
  { forceRefresh = false }: { forceRefresh?: boolean } = {},
): Promise<PlayerAssetSummaryResult> {
  const platform = resolvePlayerAssetServerId({ platformId: sgpServerId });
  if (!platform) {
    console.debug("[player-assets] stage=platform error=PLAYER_PLATFORM_UNKNOWN");
    return {
      assets: { puuid, champions: null, championSkins: null, chromaSkins: null, wardSkins: null, summonerIcons: null, emotes: null },
      status: "unavailable", errorCode: "PLAYER_PLATFORM_UNKNOWN", sgpServerId: "",
    };
  }
  sgpServerId = platform;
  const key = assetKey(puuid, sgpServerId);
  const cached = cache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < playerAssetsTtlMs) return cached.result;
  const result = await getPlayerAssetSummary(puuid, sgpServerId, forceRefresh);
  // 不可用响应可能源于刚刷新的英雄联盟令牌或短暂的本地 SGP 异常；
  // 仅缓存已验证的有效数据，这样重新打开好友资料时会自动重试，
  // 而不会一直保留空状态。
  if (result.status === "success") {
    cache.set(key, { result, fetchedAt: Date.now() });
  } else {
    cache.delete(key);
    console.debug("[player-assets]", { stage: "backend", targetPlatform: platform, error: result.errorCode });
  }
  return result;
}

export function usePlayerAssets(puuid: string, sgpServerId?: string) {
  const [state, setState] = useState<PlayerAssetsViewState & { targetKey?: string }>({ status: "idle" });
  const requestId = useRef(0);

  const load = useCallback(async (forceRefresh = false) => {
    const targetKey = assetKey(puuid, sgpServerId ?? "");
    const request = requestId.current + 1;
    requestId.current = request;
    if (!puuid || !sgpServerId) {
      setState({ targetKey, status: "unavailable", errorCode: "PLAYER_PLATFORM_UNKNOWN" });
      console.debug("[player-assets] stage=platform error=PLAYER_PLATFORM_UNKNOWN");
      return;
    }
    setState({ targetKey, status: "loading" });
    try {
      const result = await loadPlayerAssets(puuid, sgpServerId, { forceRefresh });
      if (requestId.current !== request) return;
      setState({ targetKey, summary: result.assets, status: result.status, errorCode: result.errorCode });
    } catch {
      if (requestId.current === request) setState({ targetKey, status: "error", errorCode: "SERVICE_UNAVAILABLE" });
    }
  }, [puuid, sgpServerId]);

  useEffect(() => {
    void load();
    return () => {
      requestId.current += 1;
    };
  }, [load]);

  const visible = state.targetKey === assetKey(puuid, sgpServerId ?? "") ? state : { status: "loading" as const };
  return { ...visible, refresh: () => load(true) };
}
