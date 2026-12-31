/** 本机游戏桥接包统一门面：按领域聚合重导出全部 LCU / SGP 契约类型与标准化工具 */
export type { ReplayState, ReplayMetadata, ReplayConfiguration, ReplayMatchRequest } from "./replays";
export { normalizeGameflowPhase } from "./gameflow";
export * from "./contracts/client-state";
export * from "./contracts/matches";
export * from "./contracts/player-and-gamedata";
export type * from "./contracts/player-search";
export * from "./contracts/live-game";
export * from "./contracts/bridge";
export * from "./tournament-result";
export { isTournamentChampSelectMatch } from "./tournament-lobby-match";
export { normalizeEncounterMatch, hasEncounterParticipantResult, type EncounterMatchParticipant } from "./encounter-match";
