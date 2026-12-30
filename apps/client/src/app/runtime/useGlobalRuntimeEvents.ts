import { useEffect, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { listen } from "@tauri-apps/api/event";
import { normalizeGameflowPhase, type GameClientState } from "@leaguerift/game-bridge";
import { runtimeWorkBudget } from "../../performance/RuntimeWorkBudget";
import { setUpdateActivity } from "../../features/update/updateActivity";
import type { createLocalLeagueRuntime } from "../localLeagueRuntime";

type Setter<T> = Dispatch<SetStateAction<T>>;
type QueryStage = "unavailable" | "lobby" | "champ-select" | "in-game";

function queryStageForPhase(phase?: string): QueryStage {
  switch (phase) {
    case "lobby":
    case "matchmaking":
    case "ready-check": return "lobby";
    case "champ-select": return "champ-select";
    case "game-start":
    case "in-game":
    case "pre-end-of-game":
    case "end-of-game": return "in-game";
    default: return "unavailable";
  }
}

interface GlobalRuntimeOptions {
  desktop: boolean;
  ongoingMockMode: boolean;
  clientPhase: GameClientState["phase"];
  clientConnectedRef: MutableRefObject<boolean>;
  setClient: Setter<GameClientState>;
  setLeagueDisconnected: Setter<boolean>;
  setLeagueError: Setter<string>;
  clearLeagueRuntimeState: ReturnType<typeof createLocalLeagueRuntime>["clear"];
  refreshOngoingGame: (showLoading?: boolean) => Promise<void>;
}

export function useGlobalRuntimeEvents(options: GlobalRuntimeOptions): void {
  const [, setQueryStage] = useState<QueryStage>(options.ongoingMockMode ? "champ-select" : "unavailable");

  useEffect(() => {
    const phase = options.clientPhase;
    setUpdateActivity("league-client", phase === "champ-select"
      ? { description: "英雄选择" }
      : phase === "game-start" || phase === "in-game"
        ? { description: "正在进行的对局" }
        : null);
    setQueryStage(queryStageForPhase(phase));
  }, [options.clientPhase]);

  useEffect(() => {
    if (options.ongoingMockMode || !options.desktop) return;
    let disposed = false;
    const phaseEvents = ["lcu://connection", "lcu://gameflow-phase", "lcu://gameflow-session", "lcu://champ-select", "lcu://lobby"];
    const subscriptions = phaseEvents.map((eventName) => listen<unknown>(eventName, (event) => {
      if (disposed) return;
      if (eventName === "lcu://connection" && event.payload && typeof event.payload === "object") {
        const payload = event.payload as { status?: string; region?: string; platformId?: string };
        if (payload.status === "connected") {
          options.clientConnectedRef.current = true;
          options.setClient((current) => ({
            ...current,
            connectionStatus: "connected",
            region: payload.region ?? current.region,
            updatedAt: new Date().toISOString(),
          }));
          options.setLeagueDisconnected(false);
          options.setLeagueError("");
        }
        if (payload.status === "disconnected") {
          runtimeWorkBudget.disconnect();
          options.clientConnectedRef.current = false;
          options.setClient((current) => ({ ...current, connectionStatus: "disconnected", updatedAt: new Date().toISOString() }));
          setQueryStage("unavailable");
          options.clearLeagueRuntimeState("英雄联盟客户端已关闭或 LCU 已断开", { clearPersistentDetails: true });
          return;
        }
      }
      if (eventName === "lcu://gameflow-phase" && typeof event.payload === "string") {
        const phase = normalizeGameflowPhase(event.payload);
        if (!phase) return;
        runtimeWorkBudget.observePhase(phase);
        options.setClient((current) => ({ ...current, phase, connectionStatus: "connected", updatedAt: new Date().toISOString() }));
        setQueryStage(queryStageForPhase(phase));
      }
      void options.refreshOngoingGame(false);
    }));
    void Promise.all(subscriptions).catch(() => undefined);
    return () => {
      disposed = true;
      void Promise.all(subscriptions).then((unsubscribers) => {
        unsubscribers.forEach((unsubscribe) => unsubscribe());
      }).catch(() => undefined);
    };
  }, [options.desktop]);
}
