type Row = Record<string, unknown>;
const row = (v: unknown): Row => v && typeof v === "object" ? v as Row : {};
/** 选人阶段 gameId 可能仍为 0，此时改为按已绑定房间大厅匹配。 */
export function isTournamentChampSelectMatch(flow: unknown, lobby: unknown, binding: { lobbyName: string; gameId?: string; teamSize?: number; pickType?: string }): boolean {
  const data = row(row(flow).gameData);
  if (data.isCustomGame !== true) return false;
  if (binding.gameId && data.gameId && String(data.gameId) !== binding.gameId) return false;
  const gameName = data.gameName ?? data.customLobbyName;
  if (typeof gameName === "string" && gameName) return Boolean(binding.lobbyName && gameName === binding.lobbyName);
  const config = row(row(lobby).gameConfig);
  return Boolean(binding.lobbyName && config.isCustom === true && config.customLobbyName === binding.lobbyName
    && (!binding.teamSize || config.maxTeamSize === binding.teamSize)
    && (!binding.pickType || config.pickType === binding.pickType));
}
