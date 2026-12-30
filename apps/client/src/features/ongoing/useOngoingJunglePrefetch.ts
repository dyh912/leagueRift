import { useEffect, useRef } from "react";
import type { CurrentGamePlayerCardVM } from "./currentGameViewModel";
import type { JungleRequest } from "../matches/jungleAnalysisRuntime";

/** 阵容身份确定后即开始预加载，无需等待近期战绩到达。 */
export function useOngoingJunglePrefetch(
  player: CurrentGamePlayerCardVM,
  context: string,
  onRequest?: (request?: string | JungleRequest) => void,
) {
  const requestRef = useRef(onRequest);
  requestRef.current = onRequest;
  const lastRequest = useRef<string | undefined>(undefined);
  const sampleKey = JSON.stringify(player.jungleSourceMatches.map((match) => [match.gameId, match.historySource]));
  const enabled = player.isJungle && Boolean(player.puuid) && !player.puuid.startsWith("unknown-")
    && Boolean(onRequest);
  useEffect(() => {
    if (!enabled) return;
    const key = JSON.stringify([context, player.platformId, player.puuid, sampleKey]);
    if (lastRequest.current === key) return;
    const timer = setTimeout(() => {
      lastRequest.current = key;
      requestRef.current?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, scope: "live" });
    }, 250);
    return () => clearTimeout(timer);
  }, [enabled, context, player.platformId, player.puuid, player.championId, sampleKey]);
}
