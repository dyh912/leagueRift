import { filterStatsByQueue, loadSummaryWindow } from "../ongoingSummaryCache";
import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameSnapshot,
} from "@leaguerift/game-bridge";
import type { OngoingAnalysisSettings } from "../ongoingSettings";

/** 实时对局快照更新监听回调 */
export type SnapshotListener = (snapshot: CurrentGameSnapshot) => void;

/** 单名玩家战绩摘要异步状态补丁 */
export type PlayerSummaryPatch =
  | { status: "loading" }
  | { deepLoading: boolean; deepError?: string }
  | { stats?: CurrentGamePlayerStats; requestedCount: number }
  | { error: string; empty: boolean };

/** 触发实时或模拟对局预取的配置项 */
export type RefreshOptions = {
  settings: OngoingAnalysisSettings;
  /** @deprecated 详情分批加载已交由打野加载器处理。 */
  detailConcurrency?: number;
  onSnapshot: SnapshotListener;
};

/** 按对局阶段返回身份轮询间隔毫秒数 */
export function ongoingRefreshIntervalMs(phase?: string): number {
  if (phase === "game-start") return 850;
  return phase === "champ-select" ? 2_500 : 5_000;
}

/** 判断 PUUID 是否为已解析的真实玩家标识 */
export function isResolvedPuuid(puuid?: string): puuid is string {
  return Boolean(puuid && !puuid.startsWith("unknown-") && /^[A-Za-z0-9_-]{8,128}$/.test(puuid));
}

function playerSlotKey(teamId: string, player: CurrentGamePlayer, index: number): string {
  return `${teamId}:${player.participantId ?? index}`;
}

function sameNumberArray(left: number[] | undefined, right: number[] | undefined): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function samePlayerIdentity(left: CurrentGamePlayer, right: CurrentGamePlayer): boolean {
  return left.puuid === right.puuid
    && left.summonerId === right.summonerId
    && left.gameName === right.gameName
    && left.tagLine === right.tagLine
    && left.summonerLevel === right.summonerLevel
    && left.profileIconId === right.profileIconId
    && left.championId === right.championId
    && left.position === right.position
    && left.teamId === right.teamId
    && left.participantId === right.participantId
    && left.premadeKey === right.premadeKey
    && left.premadeGroupId === right.premadeGroupId
    && left.isCurrentUser === right.isCurrentUser
    && left.isFriend === right.isFriend
    && left.privacy === right.privacy
    && left.ranked === right.ranked
    && left.championMastery === right.championMastery
    && left.profileStatus === right.profileStatus
    && sameNumberArray(left.spellIds, right.spellIds)
    && sameNumberArray(left.perkIds, right.perkIds)
    && left.primaryStyleId === right.primaryStyleId
    && left.subStyleId === right.subStyleId;
}

/** 展平获取快照中全部参战玩家列表 */
export function snapshotPlayers(snapshot?: CurrentGameSnapshot): CurrentGamePlayer[] {
  return snapshot?.teams.flatMap((team) => team.players) ?? [];
}

/** 生成用于区分不同对局的稳定主键（忽略选人到进局的阶段切换） */
export function snapshotGameKey(snapshot: CurrentGameSnapshot): string {
  const players = snapshot.teams
    .flatMap((team) => team.players.map((player) => [
      team.id,
      player.puuid,
      player.summonerId ?? "",
    ].join(":")))
    .sort()
    .join("|");
  // 阶段切换（选人阶段 → 进入对局）不应重启同一场十人
  // 对局的全部摘要查询。
  return `${snapshot.platformId ?? snapshot.region ?? "local"}:${snapshot.localPuuid ?? ""}:${snapshot.gameId ?? ""}:${snapshot.queueId ?? ""}:${players}`;
}

function activePhase(phase: CurrentGameSnapshot["phase"]): boolean {
  return phase === "champ-select" || phase === "game-start" || phase === "in-game";
}

function confirmedId(gameId?: string): string | undefined {
  return gameId && gameId !== "0" && gameId !== "-1" ? gameId : undefined;
}

/** 阵容晚于阶段更新时，同一局继续使用已发出的按玩家请求。 */
export function canContinueLiveSummary(previous: CurrentGameSnapshot | undefined, next: CurrentGameSnapshot): boolean {
  if (!previous || !activePhase(previous.phase) || !activePhase(next.phase)
    || previous.localPuuid !== next.localPuuid || previous.platformId !== next.platformId
    || previous.region !== next.region || previous.queueId !== next.queueId) return false;
  const oldId = confirmedId(previous.gameId);
  const nextId = confirmedId(next.gameId);
  if (oldId && nextId) return oldId === nextId;
  if (next.phase === "champ-select" && previous.phase !== "champ-select") return false;
  const visible = new Set(snapshotPlayers(next).filter((player) => isResolvedPuuid(player.puuid)).map((player) => player.puuid));
  return snapshotPlayers(previous).some((player) => player.puuid !== next.localPuuid && visible.has(player.puuid));
}

/** 对局编号已确认时，跨加载阶段保留尚未回填的已知阵容。 */
export function retainLoadingRoster(next: CurrentGameSnapshot, previous?: CurrentGameSnapshot): CurrentGameSnapshot {
  if (!previous || !activePhase(previous.phase) || (next.phase !== "game-start" && next.phase !== "in-game")
    || !confirmedId(next.gameId) || next.gameId !== previous.gameId || next.localPuuid !== previous.localPuuid
    || next.platformId !== previous.platformId || next.region !== previous.region || next.queueId !== previous.queueId) return next;
  const known = new Set(snapshotPlayers(next).filter((player) => isResolvedPuuid(player.puuid)).map((player) => player.puuid));
  const teams = [...next.teams];
  for (const oldTeam of previous.teams) {
    const index = teams.findIndex((team) => team.id === oldTeam.id);
    const team = teams[index];
    const carried = oldTeam.players.filter((player) => isResolvedPuuid(player.puuid) && !known.has(player.puuid));
    if (!carried.length) continue;
    if (!team) {
      teams.push({ ...oldTeam, players: carried });
    } else {
      const bySummoner = new Map(carried.filter((player) => player.summonerId).map((player) => [player.summonerId, player]));
      const players = team.players.map((player) =>
        !isResolvedPuuid(player.puuid) ? bySummoner.get(player.summonerId) ?? player : player);
      const canAppend = team.players.length < oldTeam.players.length
        && team.players.every((player) => oldTeam.players.some((old) => old.puuid === player.puuid));
      teams[index] = { ...team, players: canAppend ? [...players, ...carried] : players };
    }
  }
  return { ...next, teams };
}

/** 深拷贝返回给调用方的快照副本 */
export function cloneSnapshot(snapshot: CurrentGameSnapshot): CurrentGameSnapshot {
  return {
    ...snapshot,
    teams: snapshot.teams.map((team) => ({
      ...team,
      players: team.players.map((player) => ({ ...player })),
    })),
    premadeGroups: snapshot.premadeGroups.map((group) => ({ ...group, playerPuuids: [...group.playerPuuids] })),
  };
}

/** 向订阅者发布快照：更新外层数组引用，同时维持未变更玩家对象引用稳定 */
export function publishSnapshot(snapshot: CurrentGameSnapshot): CurrentGameSnapshot {
  // 向 React 返回新的队伍和数组外层引用，同时保持未变更玩家对象的
  // 引用稳定，使 memo 卡片在同组其他玩家更新时可以跳过重渲染。
  return {
    ...snapshot,
    teams: snapshot.teams.map((team) => ({ ...team, players: [...team.players] })),
    premadeGroups: snapshot.premadeGroups.map((group) => ({ ...group, playerPuuids: [...group.playerPuuids] })),
  };
}

/** 统计快照中已解析出真实 PUUID 的玩家数量 */
export function countResolved(snapshot: CurrentGameSnapshot): number {
  return snapshotPlayers(snapshot).filter((player) => isResolvedPuuid(player.puuid)).length;
}

/** 统计快照中已加载出近期战绩摘要的玩家数量 */
export function countLoadedSummaries(snapshot: CurrentGameSnapshot): number {
  return snapshotPlayers(snapshot).filter((player) => Boolean(player.stats)).length;
}

/** 将最新身份快照与旧快照已加载的摘要、排位、熟练度及遭遇信息无损合并 */
export function mergeIdentitySnapshot(
  identity: CurrentGameSnapshot,
  previous?: CurrentGameSnapshot,
): CurrentGameSnapshot {
  const retainPremadeGroups = Boolean(previous && !identity.premadeGroups.length
    && snapshotGameKey(identity) === snapshotGameKey(previous));
  const previousByPuuid = new Map<string, CurrentGamePlayer>();
  const previousBySlot = new Map<string, CurrentGamePlayer>();
  for (const team of previous?.teams ?? []) {
    team.players.forEach((player, index) => {
      if (isResolvedPuuid(player.puuid)) previousByPuuid.set(player.puuid, player);
      previousBySlot.set(playerSlotKey(team.id, player, index), player);
    });
  }

  return {
    ...identity,
    premadeGroups: retainPremadeGroups ? previous!.premadeGroups : identity.premadeGroups,
    gameId: identity.gameId ?? previous?.gameId,
    region: identity.region ?? previous?.region,
    platformId: identity.platformId ?? previous?.platformId,
    teams: (identity.teams.length || !previous || !["pre-end-of-game", "end-of-game"].includes(identity.phase)
      ? identity.teams
      : previous.teams).map((team) => ({
      ...team,
      players: team.players.map((player, index) => {
        const slot = previousBySlot.get(playerSlotKey(team.id, player, index));
        const previousPlayer = isResolvedPuuid(player.puuid)
          ? previousByPuuid.get(player.puuid)
          : slot?.puuid === player.puuid ? slot : undefined;
        const nextPlayer = {
          ...player,
          stats: previousPlayer?.stats,
          summaryStatus: previousPlayer?.summaryStatus,
          summaryLoading: previousPlayer?.summaryLoading,
          summaryError: previousPlayer?.summaryError,
          summaryRequestedCount: previousPlayer?.summaryRequestedCount,
          deepLoading: previousPlayer?.deepLoading,
          deepError: previousPlayer?.deepError,
          encounterInfo: previousPlayer?.encounterInfo,
          ranked: previousPlayer?.ranked,
          summonerLevel: player.summonerLevel ?? previousPlayer?.summonerLevel,
          profileIconId: player.profileIconId ?? previousPlayer?.profileIconId,
          privacy: player.privacy === "UNKNOWN" ? previousPlayer?.privacy ?? "UNKNOWN" : player.privacy,
          championMastery: previousPlayer?.championMastery,
          profileStatus: previousPlayer?.profileStatus,
          premadeGroupId: player.premadeGroupId ?? (retainPremadeGroups ? previousPlayer?.premadeGroupId : undefined),
        };
        return previousPlayer && samePlayerIdentity(previousPlayer, nextPlayer)
          ? previousPlayer
          : nextPlayer;
      }),
    })),
  };
}

/** 结合本地摘要缓存与同局保留策略，计算首屏待拉取的缺失玩家列表 */
export function prepareSummaryLoadingWithRetention(
  snapshot: CurrentGameSnapshot,
  matchCount: number,
  retainExistingSummaries: boolean,
  ttlMinutes: OngoingAnalysisSettings["cacheTtlMinutes"],
  platform?: string,
  queueId?: number,
  queueScope: OngoingAnalysisSettings["queueScope"] = "all",
  queueTag?: string,
  deepMatchCount = matchCount,
): {
  snapshot: CurrentGameSnapshot;
  missingPuuids: string[];
  deepPuuids: string[];
} {
  const missingPuuids = new Set<string>();
  const deepPuuids = new Set<string>();
  const next: CurrentGameSnapshot = {
    ...snapshot,
    teams: snapshot.teams.map((team) => ({
      ...team,
      players: team.players.map((original) => {
        const player = retainExistingSummaries ? original : { ...original, deepLoading: undefined, deepError: undefined };
        if (!isResolvedPuuid(player.puuid)) {
          if (player.summaryStatus === "empty" && !player.summaryLoading && !player.summaryError) return player;
          return {
            ...player,
            summaryStatus: "empty",
            summaryLoading: false,
            summaryError: undefined,
          };
        }
        if (retainExistingSummaries && player.stats) {
          if ((player.summaryRequestedCount ?? (player.stats.recent.length || matchCount)) < deepMatchCount) deepPuuids.add(player.puuid);
          if (player.summaryStatus === "success" && !player.summaryLoading && !player.summaryError) return player;
          return {
            ...player,
            summaryStatus: "success",
            summaryLoading: false,
            summaryError: undefined,
          };
        }
        const window = loadSummaryWindow(player.puuid, deepMatchCount, ttlMinutes, platform, queueTag);
        const cached = window && filterStatsByQueue(window.stats, queueId, queueScope);
        if ((cached && window && window.requestedCount < deepMatchCount) || (!cached && deepMatchCount > matchCount)) {
          deepPuuids.add(player.puuid);
        }
        if (window && !cached && window.requestedCount >= deepMatchCount) {
          return { ...player, stats: undefined, summaryStatus: "empty", summaryLoading: false, summaryError: undefined };
        }
        if (cached) {
          if (player.stats === cached
            && player.summaryStatus === "success"
            && !player.summaryLoading
            && !player.summaryError) return player;
          return {
            ...player,
            stats: cached,
            summaryRequestedCount: window?.requestedCount,
            summaryStatus: "success",
            summaryLoading: false,
            summaryError: undefined,
          };
        }
        missingPuuids.add(player.puuid);
        if (retainExistingSummaries && player.summaryStatus === "error") return player;
        return {
          ...player,
          stats: undefined,
          summaryRequestedCount: undefined,
          summaryStatus: "queued",
          summaryLoading: false,
          summaryError: undefined,
        };
      }),
    })),
    premadeGroups: snapshot.premadeGroups.map((group) => ({ ...group, playerPuuids: [...group.playerPuuids] })),
  };

  return { snapshot: next, missingPuuids: [...missingPuuids], deepPuuids: [...deepPuuids] };
}

/** 判断摘要错误信息是否表示“暂无近期战绩”的空数据态 */
export function isEmptySummaryError(error: string): boolean {
  return /summary is empty|no recent matches|暂无战绩/i.test(error);
}

/** 按指定最大并发度执行异步任务池 */
export async function runPool<T>(
  items: T[],
  concurrency: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const item = items[index] as T;
      index += 1;
      await run(item);
    }
  });
  await Promise.all(workers);
}
