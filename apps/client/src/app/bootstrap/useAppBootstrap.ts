import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { GameClientState, RecentMatch } from "@leaguerift/game-bridge";
import { getCapabilities, getClientState, getLocalApiStatus } from "../../bridge";
import { loadLastMatchHistoryCache } from "../../match-cache";
import { queueMetadataService } from "../../queue-metadata";
import { isLeagueClientConnected, localMatchCacheInfoFromCache, type RecentMatchCacheInfo } from "../appRuntime";
import type { createLocalLeagueRuntime } from "../localLeagueRuntime";
import { registerDesktopActivity, scheduleTrackedIdleTask, scheduleTrackedTimeout } from "../../performance/DesktopPerformanceMonitor";

type Setter<T> = Dispatch<SetStateAction<T>>;

interface AppBootstrapOptions {
  desktop: boolean;
  ongoingMockMode: boolean;
  language: string;
  theme: string;
  clientConnectedRef: MutableRefObject<boolean>;
  clearLeagueRuntimeState: ReturnType<typeof createLocalLeagueRuntime>["clear"];
  setDesktop: Setter<boolean>;
  setClient: Setter<GameClientState>;
  setRecentMatches: Setter<RecentMatch[]>;
  setMatchCacheInfo: Setter<RecentMatchCacheInfo | undefined>;
  setLocalApiMessage: Setter<string>;
}

export function useAppBootstrap(options: AppBootstrapOptions): void {
  const hydratedMatchCache = useRef(false);
  const [, setQueueMetadataVersion] = useState(0);

  useEffect(() => {
    const releaseSubscription = registerDesktopActivity("activeSubscriptions");
    const unsubscribe = queueMetadataService.subscribe(() => {
      setQueueMetadataVersion((version) => version + 1);
    });
    const cancelRefresh = scheduleTrackedIdleTask(() => {
      void queueMetadataService.refresh().catch(() => undefined);
    }, 2_000, 2_000);
    return () => {
      cancelRefresh();
      unsubscribe();
      releaseSubscription();
    };
  }, []);

  useEffect(() => {
    document.body.dataset.theme = options.theme;
    document.body.classList.add("dark");
    document.documentElement.lang = options.language;
  }, [options.language, options.theme]);

  useEffect(() => {
    const cancelHydration = scheduleTrackedIdleTask(() => {
      if (options.ongoingMockMode || hydratedMatchCache.current) return;
      hydratedMatchCache.current = true;
      const cached = loadLastMatchHistoryCache();
      if (!cached?.matches.length) return;
      options.setRecentMatches(cached.matches.slice(0, 20));
      options.setMatchCacheInfo(localMatchCacheInfoFromCache(cached));
    }, 300, 1_500);
    return cancelHydration;
  }, []);

  useEffect(() => {
    const desktopRuntime = "__TAURI_INTERNALS__" in window;
    options.setDesktop(desktopRuntime);
    if (!desktopRuntime) options.setLocalApiMessage("本机原生桥接仅 Windows 桌面端可用");
    let disposed = false;
    const cancelCapabilities = desktopRuntime
      ? scheduleTrackedIdleTask(() => {
        void getCapabilities()
          .then((capabilities) => {
            if (!disposed) options.setDesktop(capabilities.platform === "windows");
          })
          .catch(() => undefined);
      }, 800, 1_500)
      : () => {};
    return () => {
      disposed = true;
      cancelCapabilities();
    };
  }, []);

  useEffect(() => {
    if (!options.desktop) return;
    let disposed = false;
    let cancelTimer: (() => void) | undefined;
    const refreshLocalApiStatus = async () => {
      try {
        const status = await getLocalApiStatus();
        if (disposed) return;
        options.setLocalApiMessage(status.message);
        if (status.state === "starting") cancelTimer = scheduleTrackedTimeout(() => void refreshLocalApiStatus(), 1_000);
      } catch {
        if (!disposed) cancelTimer = scheduleTrackedTimeout(() => void refreshLocalApiStatus(), 2_000);
      }
    };
    void refreshLocalApiStatus();
    return () => {
      disposed = true;
      cancelTimer?.();
    };
  }, [options.desktop]);

  useEffect(() => {
    if (options.ongoingMockMode) return;
    let disposed = false;
    let cancelTimer: (() => void) | undefined;
    const schedule = (delayMs: number) => { cancelTimer = scheduleTrackedTimeout(() => void poll(), delayMs); };
    const poll = async () => {
      try {
        const next = await getClientState();
        if (disposed) return;
        const connected = isLeagueClientConnected(next);
        const wasConnected = options.clientConnectedRef.current;
        options.clientConnectedRef.current = connected;
        options.setClient(next);
        if (!connected && wasConnected) {
          options.clearLeagueRuntimeState("英雄联盟客户端已关闭或 LCU 已断开", { clearPersistentDetails: true });
        }
        schedule(next.pollIntervalMs ?? (connected ? 60_000 : 2_000));
      } catch {
        if (disposed) return;
        const wasConnected = options.clientConnectedRef.current;
        options.clientConnectedRef.current = false;
        if (wasConnected) {
          options.clearLeagueRuntimeState("英雄联盟客户端状态检测失败", { clearPersistentDetails: true });
        }
        schedule(2_000);
      }
    };
    schedule(500);
    return () => {
      disposed = true;
      cancelTimer?.();
    };
  }, []);
}
