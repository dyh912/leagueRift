import { useEffect, useMemo, useState } from "react";
import type { RecentMatch } from "@leaguerift/game-bridge";
import { getCurrentGameIdentitySnapshot } from "../../bridge";
import { hasLocalLcuAssetProtocol } from "../../shared/assets/lcuAssetOrigin";
import { queueMetadataService } from "../../queue-metadata";
import { useGameData } from "../game-data/GameDataStore";
import { buildQueuePresentations } from "./queuePresentation";
import { loadCDragonMapAssets } from "./queueMapAssets";
import { runtimeWorkBudget } from "../../performance/RuntimeWorkBudget";

export function useQueuePresentations(matches: RecentMatch[]) {
  const [registry, setRegistry] = useState(() => queueMetadataService.getAll());
  const [currentQueueId, setCurrentQueueId] = useState<number>();
  const gameData = useGameData();
  const [dragonAssets, setDragonAssets] = useState<{ version?: string; assets: Record<string, string> }>();
  useEffect(() => {
    if (Object.keys(gameData.mapAssets ?? {}).length) return;
    let active = true;
    void loadCDragonMapAssets(gameData.version).then((assets) => {
      if (active) setDragonAssets({ version: gameData.version, assets });
    });
    return () => { active = false; };
  }, [gameData.version, gameData.mapAssets]);
  useEffect(() => {
    const sync = () => setRegistry(queueMetadataService.getAll());
    const unsubscribe = queueMetadataService.subscribe(sync);
    sync();
    void queueMetadataService.refresh();
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (!hasLocalLcuAssetProtocol()) return;
    let active = true;
    let pending = false;
    const sync = async () => {
      if (pending) return;
      pending = true;
      try {
        const snapshot = await getCurrentGameIdentitySnapshot();
        if (active) {
          setCurrentQueueId(snapshot.queueId);
          if (snapshot.queueId && !queueMetadataService.getAll().some((queue) => queue.queueId === snapshot.queueId && queue.source === "lcu")) {
            void queueMetadataService.refresh();
          }
        }
      } catch { if (active) setCurrentQueueId(undefined); }
      finally { pending = false; }
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const schedule = () => {
      clearInterval(timer);
      const interval = runtimeWorkBudget.snapshot().queuePollMs;
      if (interval === undefined) return;
      void sync(); timer = setInterval(() => void sync(), interval);
    };
    const unsubscribe = runtimeWorkBudget.subscribe(schedule); schedule();
    return () => { active = false; clearInterval(timer); unsubscribe(); };
  }, []);
  return useMemo(() => buildQueuePresentations(registry, { history: matches, currentQueueId }, {
    ...(dragonAssets?.version === gameData.version ? dragonAssets?.assets : {}), ...gameData.mapAssets,
  }), [registry, matches, currentQueueId, gameData.mapAssets, gameData.version, dragonAssets]);
}
