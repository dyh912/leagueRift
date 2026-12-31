import type { TournamentParticipantResult, DraftSide } from "@leaguerift/domain";

type Row = Record<string, unknown>;
const row = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(row) : []);
const number = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  const result = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(result) && result >= 0 ? result : undefined;
};
const ids = (values: unknown[]): number[] | undefined => {
  const result = values.map(number).filter((n): n is number => n !== undefined && n > 0);
  return result.length ? result : undefined;
};

// Gameflow 包含本地游戏客户端凭据；仅允许将脱敏后的战绩历史
// 数据连同规范化参与者信息一并上传至云端。
function sanitizeResult(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeResult);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !/token|password|secret|cookie|authorization|appport|commandline/i.test(key))
      .map(([key, entry]) => [key, sanitizeResult(entry)]),
  );
}

/** 将 LCU 战绩记录集合转换为稳定赛果模型；缺失数据保持 undefined。 */
export function normalizeTournamentLcuResult(raw: unknown) {
  const root = row(raw);
  const game = row(root.game ?? raw);
  const identities = rows(game.participantIdentities);
  const teams = rows(game.teams);
  const participants: TournamentParticipantResult[] = [];
  for (const p of rows(game.participants)) {
    const identity = row(identities.find((i) => i.participantId === p.participantId)?.player);
    const playerId = identity.puuid ?? identity.summonerId ?? p.puuid ?? p.summonerId;
    const team = number(p.teamId);
    if (!playerId || (team !== 100 && team !== 200)) continue;
    const stats = row(p.stats);
    const side: DraftSide = team === 100 ? "BLUE" : "RED";
    const cs = number(stats.totalMinionsKilled);
    const jungleCs = number(stats.neutralMinionsKilled);
    participants.push({
      playerId: String(playerId),
      displayName:
        typeof identity.gameName === "string"
          ? `${identity.gameName}${identity.tagLine ? `#${identity.tagLine}` : ""}`
          : typeof identity.summonerName === "string"
            ? identity.summonerName
            : undefined,
      side,
      championId: number(p.championId),
      win: typeof stats.win === "boolean" ? stats.win : undefined,
      kills: number(stats.kills),
      deaths: number(stats.deaths),
      assists: number(stats.assists),
      cs: cs === undefined ? undefined : cs + (jungleCs ?? 0),
      gold: number(stats.goldEarned),
      damage: number(stats.totalDamageDealtToChampions),
      spellIds: ids([p.spell1Id, p.spell2Id]),
      runeIds: ids(Array.from({ length: 6 }, (_, i) => stats[`perk${i}`])),
      itemIds: ids(Array.from({ length: 7 }, (_, i) => stats[`item${i}`])),
    });
  }
  const winners = new Set<DraftSide>(participants.filter((p) => p.win === true).map((p) => p.side));
  for (const team of teams)
    if (team.win === "Win" || team.win === true) {
      if (number(team.teamId) === 100) winners.add("BLUE");
      if (number(team.teamId) === 200) winners.add("RED");
    }
  const winnerSide = winners.size === 1 ? [...winners][0] : undefined;
  return {
    participants,
    winnerSide,
    durationSeconds: number(game.gameDuration),
    rawLcuResultJson: sanitizeResult({ game, gameId: root.gameId ?? game.gameId, collectedAt: root.collectedAt }),
  };
}

export interface TournamentLocalState {
  connected: boolean;
  phase?: string;
  gameId?: string;
  playerCount?: number;
  durationSeconds?: number;
  isCustomGame?: boolean;
}

export function normalizeTournamentGameflow(raw: unknown): TournamentLocalState {
  const flow = row(raw),
    data = row(flow.gameData);
  return {
    connected: true,
    phase: typeof flow.phase === "string" ? flow.phase : undefined,
    isCustomGame: typeof data.isCustomGame === "boolean" ? data.isCustomGame : undefined,
    gameId: data.gameId ? String(data.gameId) : undefined,
    durationSeconds: number(data.gameTime),
  };
}

export function isTournamentGameflowMatch(raw: unknown, binding: { gameId?: string; lobbyName: string }): boolean {
  const data = row(row(raw).gameData);
  if (data.isCustomGame !== true || !data.gameId) return false;
  if (binding.gameId && String(data.gameId) !== binding.gameId) return false;
  const name = data.gameName ?? data.customLobbyName;
  return typeof name !== "string" || !name || name === binding.lobbyName;
}

export function tournamentLobbyPlayerCount(raw: unknown): number | undefined {
  const lobby = row(raw);
  return Array.isArray(lobby.members) ? lobby.members.length : undefined;
}

/** myTeam 表示本地玩家所在队伍，绝不隐式等价于蓝方（BLUE）。 */
export function normalizeTournamentNativeDraft(raw: unknown, gameflow: unknown) {
  const session = row(raw),
    data = row(row(gameflow).gameData);
  const teamOne = rows(data.teamOne),
    teamTwo = rows(data.teamTwo);
  const cells = new Map<number, { side: DraftSide; playerId?: string }>();
  for (const p of [...rows(session.myTeam), ...rows(session.theirTeam)]) {
    const cell = number(p.cellId);
    const identity = p.puuid ?? p.summonerId;
    const contains = (team: Row[]) =>
      team.some((member) => identity && (member.puuid === identity || member.summonerId === identity));
    const teamId = number(p.teamId);
    const side: DraftSide | undefined =
      teamId === 100
        ? "BLUE"
        : teamId === 200
          ? "RED"
          : contains(teamOne)
            ? "BLUE"
            : contains(teamTwo)
              ? "RED"
              : undefined;
    if (cell !== undefined && side) cells.set(cell, { side, playerId: identity ? String(identity) : undefined });
  }
  return rows(
    Array.isArray(session.actions) ? session.actions.flatMap((a) => (Array.isArray(a) ? a : [])) : [],
  ).flatMap((action) => {
    const member = cells.get(number(action.actorCellId) ?? -1),
      championId = number(action.championId);
    if (!member || !championId || action.completed !== true || !["ban", "pick"].includes(String(action.type)))
      return [];
    return [
      {
        actionType: action.type === "ban" ? ("BAN" as const) : ("PICK" as const),
        side: member.side,
        playerId: member.playerId,
        championId,
        completed: true,
      },
    ];
  });
}
