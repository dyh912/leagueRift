import type { ClientPhase } from "./index";

const phases: Record<string, ClientPhase> = {
  None: "ready", Lobby: "lobby", Matchmaking: "matchmaking", ReadyCheck: "ready-check",
  ChampSelect: "champ-select", GameStart: "game-start", InProgress: "in-game", Reconnect: "in-game",
  PreEndOfGame: "pre-end-of-game", WaitingForStats: "pre-end-of-game", EndOfGame: "end-of-game",
};
const normalized = new Set(Object.values(phases));

export function normalizeGameflowPhase(value: unknown): ClientPhase | undefined {
  if (typeof value !== "string") return undefined;
  if (Object.hasOwn(phases, value)) return phases[value];
  return normalized.has(value as ClientPhase) ? value as ClientPhase : undefined;
}
