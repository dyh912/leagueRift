import { appendSimulationAction, simulationDraft, simulationModeLabels, type SimulationAction, type SimulationConfig } from "@leaguerift/domain/bp-simulation";
export interface SoloSimulationState { config: SimulationConfig; actions: SimulationAction[]; gameNo: number }
export const defaultSimulationConfig: SimulationConfig = { mode: "FIVE_V_FIVE_STANDARD_BP", banCount: 3, allowMirror: false };
export const soloStorageKey = "leaguerift.bp-simulation.solo.v1";
export function readSoloSimulation(raw: string | null): SoloSimulationState | undefined {
  try {
    if (!raw) return undefined;
    const value = JSON.parse(raw) as SoloSimulationState;
    if (!value.config || !Object.hasOwn(simulationModeLabels, value.config.mode) || ![1, 3, 5].includes(value.config.banCount)
      || typeof value.config.allowMirror !== "boolean" || !Number.isInteger(value.gameNo) || value.gameNo < 1 || value.gameNo > 5
      || !Array.isArray(value.actions) || value.actions.length > 100) return undefined;
    if (!value.config.mode.startsWith("SOLO") && value.config.allowMirror) return undefined;
    for (let i = 1; i <= value.gameNo; i++) {
      const draft = simulationDraft(value.config, value.actions, i);
      if (i < value.gameNo && draft.phase !== "COMPLETE") return undefined;
    }
    if (value.actions.some(a => a.gameNo < 1 || a.gameNo > value.gameNo)) return undefined;
    return value;
  } catch { return undefined; }
}
export function submitSoloChampion(state: SoloSimulationState, id: number): SoloSimulationState {
  const draft = simulationDraft(state.config, state.actions, state.gameNo);
  return { ...state, actions: appendSimulationAction(state.config, state.actions, state.gameNo, id, draft.currentSide) };
}
export function undoSoloChampion(state: SoloSimulationState): SoloSimulationState {
  const last = state.actions.at(-1);
  return last?.gameNo === state.gameNo ? { ...state, actions: state.actions.slice(0, -1) } : state;
}
export function nextSoloGame(state: SoloSimulationState): SoloSimulationState {
  if (simulationDraft(state.config, state.actions, state.gameNo).phase !== "COMPLETE") throw new Error("请先完成当前局 BP");
  if (state.gameNo >= 5) throw new Error("已完成5局，请重新开始模拟");
  return { ...state, gameNo: state.gameNo + 1 };
}
