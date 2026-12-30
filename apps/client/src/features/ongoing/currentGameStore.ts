import type {
  CurrentGamePlayer,
  CurrentGameSnapshot,
  CurrentGameTeam,
} from "@leaguerift/game-bridge";

export interface CurrentGameStoreGame {
  phase: CurrentGameSnapshot["phase"];
  gameId?: string;
  queueId?: number;
  queueName?: string;
  mapId?: number;
  mapName?: string;
  gameMode?: string;
  region?: string;
  platformId?: string;
  localPuuid: string;
  collectedAt: string;
}

export interface CurrentGameStoreTeam {
  id: string;
  name: string;
  side: CurrentGameTeam["side"];
  playerPuuids: string[];
}

export interface CurrentGameStore {
  game: CurrentGameStoreGame;
  teamOrder: string[];
  teamsById: Record<string, CurrentGameStoreTeam>;
  blueTeam: string[];
  redTeam: string[];
  playersByPuuid: Record<string, CurrentGamePlayer>;
  premadeGroups: CurrentGameSnapshot["premadeGroups"];
}

export interface CurrentGamePlayerDomainState {
  summoner: Pick<CurrentGamePlayer, "puuid" | "gameName" | "tagLine" | "summonerLevel" | "profileIconId" | "privacy">;
  ranked: CurrentGamePlayer["ranked"];
  matchHistory: Pick<CurrentGamePlayer, "stats" | "summaryStatus" | "summaryLoading" | "summaryError" | "deepLoading" | "deepError">;
  encounter: Pick<CurrentGamePlayer, "encounterInfo">;
  jungle: Pick<CurrentGamePlayer, "championId" | "position" | "spellIds">;
}

function playerKey(teamId: string, player: CurrentGamePlayer, index: number): string {
  return player.puuid || `${teamId}:${player.participantId ?? index}`;
}

function gameFromSnapshot(snapshot: CurrentGameSnapshot): CurrentGameStoreGame {
  return Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => key !== "teams" && key !== "premadeGroups"),
  ) as CurrentGameStoreGame;
}

/** 规范化单份 LCU 快照，使玩家更新可按 PUUID 精准定位。 */
export function normalizeCurrentGameStore(snapshot: CurrentGameSnapshot): CurrentGameStore {
  const playersByPuuid: Record<string, CurrentGamePlayer> = {};
  const teamsById: Record<string, CurrentGameStoreTeam> = {};
  const teamOrder: string[] = [];
  const blueTeam: string[] = [];
  const redTeam: string[] = [];

  snapshot.teams.forEach((team) => {
    const playerPuuids = team.players.map((player, index) => {
      const key = playerKey(team.id, player, index);
      playersByPuuid[key] = player;
      return key;
    });
    teamsById[team.id] = {
      id: team.id,
      name: team.name,
      side: team.side,
      playerPuuids,
    };
    teamOrder.push(team.id);
    if (team.side === "blue" || team.side === "ally") blueTeam.push(...playerPuuids);
    if (team.side === "red" || team.side === "enemy") redTeam.push(...playerPuuids);
  });

  return {
    game: gameFromSnapshot(snapshot),
    teamOrder,
    teamsById,
    blueTeam,
    redTeam,
    playersByPuuid,
    premadeGroups: snapshot.premadeGroups,
  };
}

export function selectCurrentGamePlayer(store: CurrentGameStore, puuid: string): CurrentGamePlayer | undefined {
  return store.playersByPuuid[puuid];
}

export function selectCurrentGameTeamPlayers(store: CurrentGameStore, teamId: string): CurrentGamePlayer[] {
  return (store.teamsById[teamId]?.playerPuuids ?? [])
    .map((puuid) => store.playersByPuuid[puuid])
    .filter((player): player is CurrentGamePlayer => Boolean(player));
}

/** 领域选择器避免卡片消费方直接依赖整条玩家记录。 */
export function selectCurrentGamePlayerDomains(store: CurrentGameStore, puuid: string): CurrentGamePlayerDomainState | undefined {
  const player = selectCurrentGamePlayer(store, puuid);
  if (!player) return undefined;
  return {
    summoner: {
      puuid: player.puuid,
      gameName: player.gameName,
      tagLine: player.tagLine,
      summonerLevel: player.summonerLevel,
      profileIconId: player.profileIconId,
      privacy: player.privacy,
    },
    ranked: player.ranked,
    matchHistory: {
      stats: player.stats,
      summaryStatus: player.summaryStatus,
      summaryLoading: player.summaryLoading,
      summaryError: player.summaryError,
      deepLoading: player.deepLoading,
      deepError: player.deepError,
    },
    encounter: { encounterInfo: player.encounterInfo },
    jungle: { championId: player.championId, position: player.position, spellIds: player.spellIds },
  };
}

/** 仅增量更新单个玩家，不重建无关玩家对象。 */
export function updateCurrentGamePlayer(
  store: CurrentGameStore,
  puuid: string,
  patch: Partial<CurrentGamePlayer>,
): CurrentGameStore {
  const current = store.playersByPuuid[puuid];
  if (!current) return store;
  const nextPlayer = { ...current, ...patch };
  if (Object.keys(patch).every((key) => current[key as keyof CurrentGamePlayer] === nextPlayer[key as keyof CurrentGamePlayer])) {
    return store;
  }
  return {
    ...store,
    playersByPuuid: { ...store.playersByPuuid, [puuid]: nextPlayer },
  };
}

export function currentGameStoreToSnapshot(store: CurrentGameStore): CurrentGameSnapshot {
  return {
    ...store.game,
    teams: store.teamOrder
      .map((teamId) => store.teamsById[teamId])
      .filter((team): team is CurrentGameStoreTeam => Boolean(team))
      .map((team) => ({
        id: team.id,
        name: team.name,
        side: team.side,
        players: team.playerPuuids
          .map((puuid) => store.playersByPuuid[puuid])
          .filter((player): player is CurrentGamePlayer => Boolean(player)),
      })),
    premadeGroups: store.premadeGroups,
  };
}
