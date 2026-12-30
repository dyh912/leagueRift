import type { DraftActionRecord, DraftSide, TournamentDraftSession } from "./tournament-series.ts";
import { applyDraftAction, createDraftSessionState, DraftRuleError } from "@leaguerift/domain/draft-rules";

export type SimulationMode = "SOLO_NO_BAN" | "SOLO_APP_BP" | "FIVE_V_FIVE_STANDARD_BP" | "FIVE_V_FIVE_GLOBAL_BP";
export interface SimulationConfig {
  mode: SimulationMode;
  banCount: 1 | 3 | 5;
  allowMirror: boolean;
}
export interface SimulationAction { championId: number; side: DraftSide; actionType: "BAN" | "PICK"; gameNo: number; order: number }
export interface SimulationRoom {
  id: string; ownerId: string; receiverId: string; ownerSide: DraftSide;
  ownerName: string; receiverName: string;
  config: SimulationConfig; status: "WAITING" | "RUNNING" | "CLOSED";
  gameNo: number; revision: number; expiresAt: string; updatedAt: string;
}
export interface SimulationRoomView { room: SimulationRoom; actions: SimulationAction[] }
export const simulationModeLabels: Record<SimulationMode, string> = {
  SOLO_NO_BAN: "Solo · 无 Ban", SOLO_APP_BP: "Solo · 自定义 BP",
  FIVE_V_FIVE_STANDARD_BP: "5v5 · 标准征召", FIVE_V_FIVE_GLOBAL_BP: "5v5 · 全局 BP",
};
type Turn = { side: DraftSide; actionType: "BAN" | "PICK" };
export function simulationTurns(config: SimulationConfig): Turn[] {
  const alternate = (count: number, actionType: Turn["actionType"]): Turn[] =>
    Array.from({ length: count }, (_, i) => ({ side: i % 2 ? "RED" : "BLUE", actionType }));
  if (config.mode === "SOLO_NO_BAN") return alternate(2, "PICK");
  if (config.mode === "SOLO_APP_BP") return [...alternate(config.banCount * 2, "BAN"), ...alternate(2, "PICK")];
  if (config.mode === "FIVE_V_FIVE_GLOBAL_BP") return [...alternate(10, "BAN"), ...alternate(10, "PICK")];
  const phases: Array<[Turn["actionType"], DraftSide[]]> = [
    ["BAN", ["BLUE", "RED", "BLUE", "RED", "BLUE", "RED"]],
    ["PICK", ["BLUE", "RED", "RED", "BLUE", "BLUE", "RED"]],
    ["BAN", ["RED", "BLUE", "RED", "BLUE"]],
    ["PICK", ["RED", "BLUE", "BLUE", "RED"]],
  ];
  return phases.flatMap(([actionType, sides]) => sides.map(side => ({ side, actionType })));
}
export function simulationDraft(config: SimulationConfig, actions: SimulationAction[], gameNo: number): TournamentDraftSession {
  const history = config.mode === "FIVE_V_FIVE_GLOBAL_BP"
    ? actions.filter(a => a.gameNo < gameNo && a.actionType === "PICK").map(a => a.championId) : [];
  const draft = createDraftSessionState({ id: "simulation", seriesId: "simulation", gameId: `simulation-${gameNo}`,
    gameNo, mode: config.mode === "FIVE_V_FIVE_STANDARD_BP" ? "FIVE_V_FIVE_GLOBAL_BP" : config.mode,
    inheritedDisabledChampionIds: history, allowMirrorPick: config.mode.startsWith("SOLO") && config.allowMirror,
    banCountPerSide: config.banCount, now: 0 });
  const turns = simulationTurns(config);
  const current = actions.filter(a => a.gameNo === gameNo).sort((a, b) => a.order - b.order);
  for (let i = 0; i < current.length; i++) {
    const turn = turns[i];
    if (!turn || current[i].order !== i + 1) throw new DraftRuleError("模拟回合记录无效");
    draft.phase = turn.actionType; draft.currentSide = turn.side;
    applyDraftAction(draft, { ...current[i], id: String(i), gameId: draft.gameId,
      completed: true, timestamp: 0 } satisfies DraftActionRecord, 0);
  }
  const next = turns[current.length];
  draft.phase = next?.actionType ?? "COMPLETE";
  draft.currentSide = next?.side ?? "BLUE";
  return draft;
}
export function appendSimulationAction(config: SimulationConfig, actions: SimulationAction[], gameNo: number,
  championId: number, side: DraftSide): SimulationAction[] {
  const draft = simulationDraft(config, actions, gameNo);
  if (draft.phase !== "BAN" && draft.phase !== "PICK") throw new DraftRuleError("本局 BP 已完成");
  const action: SimulationAction = { championId, side, actionType: draft.phase, gameNo,
    order: actions.filter(a => a.gameNo === gameNo).length + 1 };
  applyDraftAction(draft, { ...action, id: "next", gameId: draft.gameId, completed: true, timestamp: 0 }, 0);
  return [...actions, action];
}
