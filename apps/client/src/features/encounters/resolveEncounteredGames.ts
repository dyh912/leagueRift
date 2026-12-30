import type {
  EncounteredGameRecord,
  MatchDetail,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";

export type EncounterGameSource = "saved" | "recent" | "saved+recent";
export type EncounterRelation = "teammate" | "opponent" | null;

export type ResolvedEncounterGame = {
  record: EncounteredGameRecord;
  source: EncounterGameSource;
  gameCreation: number;
  relation: EncounterRelation;
  self?: MatchRosterPlayer;
  target?: MatchRosterPlayer;
  summary?: RecentMatch;
};

export type ResolveEncounteredGamesOptions = {
  selfPuuid: string;
  targetPuuid: string;
  savedGames: readonly EncounteredGameRecord[];
  histories: readonly RecentMatch[];
  cachedGames?: ReadonlyMap<string, MatchDetail>;
  region?: string;
  platformId?: string;
};

export type ResolvedEncounteredGames = {
  games: ResolvedEncounterGame[];
  total: number;
  lastMetAt?: number;
  /** 新发现的同局记录由调用方异步持久化。 */
  newGames: ResolvedEncounterGame[];
};

type MatchSide = "ally" | "enemy";

function normalizedPuuid(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

function timestampMillis(value: number | undefined): number {
  if (!Number.isFinite(value) || !value) return 0;
  return value > 10_000_000_000 ? Math.trunc(value) : Math.trunc(value * 1_000);
}

function stableSyntheticId(gameId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < gameId.length; index += 1) {
    hash ^= gameId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  // 合成 ID 绝不会传给 delete_encountered_game；将其保持为负数
  // 可明确该边界，并避免与 SQLite 自增 ID 冲突。
  return -Math.max(1, hash >>> 0);
}

function matchPlayers(match: RecentMatch): Array<{ player: MatchRosterPlayer; side: MatchSide }> {
  const players: Array<{ player: MatchRosterPlayer; side: MatchSide }> = [];
  const seen = new Set<string>();
  const append = (player: MatchRosterPlayer | undefined, side: MatchSide) => {
    const key = normalizedPuuid(player?.puuid);
    if (!player || !key || seen.has(key)) return;
    seen.add(key);
    players.push({ player, side });
  };
  for (const player of match.allyRoster ?? []) append(player, "ally");
  for (const player of match.enemyRoster ?? []) append(player, "enemy");
  // 部分斗魂竞技场载荷会单独给出权威队伍列表，但仅作兜底使用，
  // 因为当前 LCU/SGP 响应中的常规双方名单通常已经包含相同的玩家数据。
  // 仅在常规名单缺失时再回退读取。
  for (const team of match.arenaTeams ?? []) {
    for (const player of team.players ?? []) {
      const side: MatchSide = team.teamIdentifier === match.teamIdentifier ? "ally" : "enemy";
      append(player, side);
    }
  }
  return players;
}

function relationFor(
  self: { player: MatchRosterPlayer; side: MatchSide },
  target: { player: MatchRosterPlayer; side: MatchSide },
): EncounterRelation {
  const selfTeam = self.player.teamIdentifier?.trim();
  const targetTeam = target.player.teamIdentifier?.trim();
  if (selfTeam && targetTeam) return selfTeam === targetTeam ? "teammate" : "opponent";
  return self.side === target.side ? "teammate" : "opponent";
}

function queueType(match: RecentMatch): string | undefined {
  return match.queueName?.trim()
    || match.queueCategory
    || match.gameMode?.trim()
    || (Number.isFinite(match.queueId) ? String(match.queueId) : undefined);
}

function persistedTeamIdentifier(player: MatchRosterPlayer, side: MatchSide): string {
  if (player.teamIdentifier?.trim()) return player.teamIdentifier;
  if (player.playerSubteamId !== undefined) return `CHERRY-${player.playerSubteamId}`;
  if (player.teamId !== undefined) return `TEAM-${player.teamId}`;
  return side === "ally" ? "TEAM-ALLY" : "TEAM-ENEMY";
}

function savedRecord(record: EncounteredGameRecord): ResolvedEncounterGame {
  return {
    record,
    source: "saved",
    gameCreation: record.encounteredAt,
    relation: null,
  };
}

function dynamicRecord(
  match: RecentMatch,
  selfPuuid: string,
  targetPuuid: string,
  region: string,
  platformId: string,
  self: { player: MatchRosterPlayer; side: MatchSide },
  target: { player: MatchRosterPlayer; side: MatchSide },
): ResolvedEncounterGame | undefined {
  const gameId = String(match.gameId ?? "").trim();
  if (!gameId) return undefined;
  const gameCreation = timestampMillis(match.startedAt);
  if (!gameCreation) return undefined;
  return {
    record: {
      id: stableSyntheticId(gameId),
      gameId,
      targetPuuid,
      selfPuuid,
      region,
      platformId,
      queueType: queueType(match),
      encounteredAt: gameCreation,
      relation: relationFor(self, target) ?? undefined,
    },
    source: "recent",
    gameCreation,
    relation: relationFor(self, target),
    self: self.player,
    target: target.player,
    summary: match,
  };
}

/**
 * 将持久化的同局记录与已加载的战绩摘要合并。
 * 动态发现刻意仅限同一场对局中同时包含双方 PUUID 的摘要；
 * 仅凭对局 ID 列表去匹配目标玩家并不足够，容易产生误判同局记录。
 */
export function resolveEncounteredGames({
  selfPuuid,
  targetPuuid,
  savedGames,
  histories,
  cachedGames,
  region = "unknown",
  platformId = "unknown",
}: ResolveEncounteredGamesOptions): ResolvedEncounteredGames {
  const savedByGameId = new Map<string, ResolvedEncounterGame>();
  for (const record of savedGames) {
    const gameId = String(record.gameId ?? "").trim();
    if (!gameId) continue;
    const existing = savedByGameId.get(gameId);
    if (!existing || record.encounteredAt > existing.record.encounteredAt) {
      savedByGameId.set(gameId, savedRecord(record));
    }
  }

  const recentByGameId = new Map<string, ResolvedEncounterGame>();
  for (const match of histories) {
    const players = matchPlayers(match);
    const self = players.find(({ player }) => normalizedPuuid(player.puuid) === normalizedPuuid(selfPuuid));
    const target = players.find(({ player }) => normalizedPuuid(player.puuid) === normalizedPuuid(targetPuuid));
    if (!self || !target) continue;
    const gameId = String(match.gameId ?? "").trim();
    if (!gameId || recentByGameId.has(gameId)) continue;
    const resolved = dynamicRecord(match, selfPuuid, targetPuuid, region, platformId, self, target);
    if (resolved) recentByGameId.set(gameId, resolved);
  }

  const allByGameId = new Map<string, ResolvedEncounterGame>();
  for (const [gameId, saved] of savedByGameId) allByGameId.set(gameId, saved);
  for (const [gameId, recent] of recentByGameId) {
    const saved = allByGameId.get(gameId);
    if (!saved) {
      allByGameId.set(gameId, recent);
      continue;
    }
    allByGameId.set(gameId, {
      ...recent,
      record: {
        ...saved.record,
        // 对局真实创建时间比实时对局流观察器恰好保存该行时的时间戳更可靠。
        // 优先使用真实对局时间。
        encounteredAt: recent.gameCreation || saved.record.encounteredAt,
        relation: recent.relation ?? undefined,
      },
      source: "saved+recent",
    });
  }

  // 解析器刻意接收 `cachedGames`，使调用方可直接传入现有 MatchDetail LRU，
  // 而无需额外维护同局缓存；
  // 它仅作为缺少 startedAt 的旧摘要的时间戳兜底来源。
  if (cachedGames) {
    for (const [gameId, detail] of cachedGames) {
      const current = allByGameId.get(gameId);
      const game = detail?.game as Record<string, unknown> | undefined;
      const rawCreation = game && (game.gameCreation ?? game.gameStartTime);
      const numericCreation = typeof rawCreation === "number"
        ? rawCreation
        : typeof rawCreation === "string" && Number.isFinite(Number(rawCreation))
          ? Number(rawCreation)
          : undefined;
      const creation = timestampMillis(numericCreation);
      if (current && creation > current.gameCreation) {
        allByGameId.set(gameId, { ...current, gameCreation: creation });
      }
    }
  }

  const games = [...allByGameId.values()]
    .sort((left, right) => right.gameCreation - left.gameCreation || right.record.id - left.record.id);
  const newGames = games.filter((game) => game.source === "recent");
  const lastMetAt = games.reduce<number | undefined>(
    (latest, game) => latest === undefined ? game.gameCreation : Math.max(latest, game.gameCreation),
    undefined,
  );
  return { games, total: games.length, lastMetAt, newGames };
}

export function encounterPersistenceInput(
  game: ResolvedEncounterGame,
): {
  gameId: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  queueType?: string;
  encounteredAt: number;
  participants: Array<{ puuid: string; teamId: string }>;
} | undefined {
  const match = game.summary;
  if (!match) return undefined;
  const participants = matchPlayers(match).map(({ player, side }) => ({
    puuid: player.puuid,
    teamId: persistedTeamIdentifier(player, side),
  }));
  if (!participants.some((participant) => normalizedPuuid(participant.puuid) === normalizedPuuid(game.record.selfPuuid))) {
    return undefined;
  }
  return {
    gameId: game.record.gameId,
    selfPuuid: game.record.selfPuuid,
    region: game.record.region,
    platformId: game.record.platformId,
    queueType: game.record.queueType,
    encounteredAt: game.gameCreation,
    participants,
  };
}
