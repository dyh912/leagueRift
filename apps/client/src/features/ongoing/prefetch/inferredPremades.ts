import type {
  CurrentGamePremadeGroup,
  CurrentGameSnapshot,
  EncounteredGameRecord,
  EncounterSummary,
} from "@leaguerift/game-bridge";
import { isOngoingAnalysisSample } from "../ongoingSummaryCache";
import { defaultPremadeMatchThreshold, type OngoingQueueScope } from "../ongoingSettings";

const PREMADE_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

/** 按队列范围生成 SGP 队列标签（例如 q_420），对齐 LeagueAkari 服务端过滤逻辑 */
export function resolveOngoingQueueTag(
  queueId: number | undefined,
  queueScope: OngoingQueueScope,
): string | undefined {
  if (queueScope !== "current") return undefined;
  if (typeof queueId !== "number" || !Number.isInteger(queueId) || queueId <= 0) return undefined;
  return `q_${queueId}`;
}

function normPuuid(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

function normalizeTimestampMs(value: number | undefined): number {
  if (!Number.isFinite(value) || !value) return 0;
  return value > 10_000_000_000 ? Math.trunc(value) : Math.trunc(value * 1_000);
}

function syntheticEncounterId(gameId: string): number {
  let hash = 2166136261;
  for (let index = 0; index < gameId.length; index += 1) {
    hash ^= gameId.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return -Math.max(1, hash >>> 0);
}

/**
 * 参考 LeagueAkari v1.5.1 `_inferPremadeTeams` 与 `mergedPremadeTeamMap`：
 * 基于十人已加载近期战绩中的同队共同对局，推断开黑小队并与 LCU 已知 party 合并。
 */
export function mergeInferredPremadeGroups(
  snapshot: CurrentGameSnapshot,
  threshold = defaultPremadeMatchThreshold,
): CurrentGameSnapshot {
  const excludeGameId = snapshot.gameId?.trim();
  const teamByPuuid = new Map<string, string>();
  const canonicalPuuid = new Map<string, string>();
  for (const team of snapshot.teams) {
    for (const player of team.players) {
      const key = normPuuid(player.puuid);
      if (!key || key.startsWith("unknown-")) continue;
      teamByPuuid.set(key, team.id);
      canonicalPuuid.set(key, player.puuid);
    }
  }
  const existingPartyGroups = snapshot.premadeGroups.filter((group) => group.source === "party");
  if (teamByPuuid.size < 2 && existingPartyGroups.length === snapshot.premadeGroups.length) return snapshot;

  // 对每场历史对局去重记录同队出现的本局玩家集合，防止同一对局被双方战绩重复计数。
  const sharedTeamGames = new Map<string, Set<string>>();
  for (const team of snapshot.teams) {
    for (const player of team.players) {
      const selfKey = normPuuid(player.puuid);
      for (const match of player.stats?.recent ?? []) {
        const gameId = String(match.gameId ?? "").trim();
        if (!gameId || gameId === excludeGameId || !isOngoingAnalysisSample(match)) continue;
        const teammates = match.teammatePuuids;
        if (!teammates?.length) continue;
        const matchedKeys = teammates
          .map(normPuuid)
          .filter((key) => teamByPuuid.has(key));
        if (selfKey && teamByPuuid.has(selfKey) && !matchedKeys.includes(selfKey)) {
          matchedKeys.push(selfKey);
        }
        const unique = [...new Set(matchedKeys)].sort();
        if (unique.length < 2) continue;
        const groupKey = `${gameId}:${unique[0]}`;
        const set = sharedTeamGames.get(groupKey) ?? new Set<string>();
        for (const key of unique) set.add(key);
        sharedTeamGames.set(groupKey, set);
      }
    }
  }

  // 统计同一当前队伍内每对玩家在历史战绩中同队的次数。
  const pairGames = new Map<string, Set<string>>();
  for (const [groupKey, playersInGame] of sharedTeamGames) {
    const gameId = groupKey.slice(0, groupKey.lastIndexOf(":"));
    const list = [...playersInGame];
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const left = list[i];
        const right = list[j];
        if (teamByPuuid.get(left) !== teamByPuuid.get(right)) continue;
        const pairKey = left < right ? `${left}|${right}` : `${right}|${left}`;
        const games = pairGames.get(pairKey) ?? new Set<string>();
        games.add(gameId);
        pairGames.set(pairKey, games);
      }
    }
  }

  // 合并已有 LCU party 分组与推断出的高置信度同队边（并查集）。
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    const current = parent.get(key) ?? key;
    if (current === key) return key;
    const root = find(current);
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const group of existingPartyGroups) {
    const keys = group.playerPuuids.map(normPuuid).filter((key) => teamByPuuid.get(key) === group.teamId);
    for (let i = 1; i < keys.length; i += 1) union(keys[0], keys[i]);
  }

  let hasInferredEdge = false;
  const candidates = [...pairGames].filter(([, games]) => games.size >= threshold)
    .sort(([leftPair, leftGames], [rightPair, rightGames]) => rightGames.size - leftGames.size || leftPair.localeCompare(rightPair));
  for (const [pairKey, games] of candidates) {
    const [left, right] = pairKey.split("|");
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot === rightRoot) continue;
    const members = [...teamByPuuid.keys()].filter((key) => [leftRoot, rightRoot].includes(find(key)));

    // 阻止分别与同一人组队过的玩家被串联为一个小队。所有成员必须共同出现。
    const together = [...games].filter((gameId) => members.every((a, index) => members.slice(index + 1).every((b) =>
      pairGames.get(a < b ? `${a}|${b}` : `${b}|${a}`)?.has(gameId),
    )));
    if (together.length < threshold) continue;
    union(left, right);
    hasInferredEdge = true;
  }

  if (!hasInferredEdge && existingPartyGroups.length === snapshot.premadeGroups.length) return snapshot;

  const components = new Map<string, string[]>();
  for (const key of teamByPuuid.keys()) {
    const root = find(key);
    const list = components.get(root) ?? [];
    list.push(key);
    components.set(root, list);
  }

  const nextGroups: CurrentGamePremadeGroup[] = [];
  const labelByPuuid = new Map<string, string>();
  let labelIndex = 0;

  // 保持队伍先后顺序稳定分配小队 A / B / C...
  const teamOrder = new Map(snapshot.teams.map((team, idx) => [team.id, idx]));
  const sortedComponents = [...components.values()]
    .filter((members) => members.length > 1)
    .sort((left, right) => {
      const teamDiff = (teamOrder.get(teamByPuuid.get(left[0]) ?? "") ?? 99)
        - (teamOrder.get(teamByPuuid.get(right[0]) ?? "") ?? 99);
      return teamDiff || right.length - left.length || left[0].localeCompare(right[0]);
    });

  for (const members of sortedComponents) {
    const teamId = teamByPuuid.get(members[0]) ?? "";
    const label = PREMADE_LABELS[labelIndex] ?? `G${labelIndex + 1}`;
    labelIndex += 1;
    const isParty = existingPartyGroups.some((group) => group.teamId === teamId
      && members.every((key) => group.playerPuuids.some((puuid) => normPuuid(puuid) === key)));
    const playerPuuids = members.map((key) => canonicalPuuid.get(key) ?? key);
    nextGroups.push({
      id: label,
      teamId,
      source: isParty ? "party" : "inferred",
      playerPuuids,
    });
    for (const key of members) labelByPuuid.set(key, label);
  }

  return {
    ...snapshot,
    premadeGroups: nextGroups,
    teams: snapshot.teams.map((team) => ({
      ...team,
      players: team.players.map((player) => {
        const nextGroupId = labelByPuuid.get(normPuuid(player.puuid));
        return player.premadeGroupId === nextGroupId
          ? player
          : { ...player, premadeGroupId: nextGroupId };
      }),
    })),
  };
}

/**
 * 零额外网络请求、零数据库写入的动态遭遇合并：
 * 直接从已加载的十人战绩摘要（`teammatePuuids` / `opponentPuuids`）中发现与本机玩家的共同历史对局，
 * 供实况对局与模拟分析立即展示「遇到过」标签与历史同局悬浮明细。
 */
export function mergeInMemoryDynamicEncounters(
  snapshot: CurrentGameSnapshot,
  excludeGameId?: string,
): CurrentGameSnapshot {
  const selfPuuid = snapshot.localPuuid?.trim();
  const selfKey = normPuuid(selfPuuid);
  if (!selfPuuid || !selfKey || selfKey.startsWith("unknown-")) return snapshot;

  const region = snapshot.region ?? snapshot.platformId ?? "unknown";
  const platformId = snapshot.platformId ?? "unknown";
  const excluded = excludeGameId?.trim();

  // 汇总每个目标玩家与本机玩家的共同对局（来源于本机战绩或对方战绩）。
  const sharedByTarget = new Map<string, Map<string, EncounteredGameRecord>>();
  const recordShared = (
    targetPuuid: string,
    gameId: string,
    startedAt: number,
    relation: "teammate" | "opponent",
    queueType?: string,
  ) => {
    if (!gameId || gameId === excluded) return;
    const targetKey = normPuuid(targetPuuid);
    if (!targetKey || targetKey === selfKey) return;
    const encounteredAt = normalizeTimestampMs(startedAt);
    if (!encounteredAt) return;
    let perTarget = sharedByTarget.get(targetKey);
    if (!perTarget) {
      perTarget = new Map();
      sharedByTarget.set(targetKey, perTarget);
    }
    if (!perTarget.has(gameId)) {
      perTarget.set(gameId, {
        id: syntheticEncounterId(gameId),
        gameId,
        targetPuuid,
        selfPuuid,
        region,
        platformId,
        queueType,
        encounteredAt,
        relation,
      });
    }
  };

  const targetPuuidByKey = new Map<string, string>();
  for (const team of snapshot.teams) {
    for (const player of team.players) {
      const key = normPuuid(player.puuid);
      if (key && key !== selfKey && !key.startsWith("unknown-")) {
        targetPuuidByKey.set(key, player.puuid);
      }
    }
  }

  for (const team of snapshot.teams) {
    for (const player of team.players) {
      const ownerKey = normPuuid(player.puuid);
      for (const match of player.stats?.recent ?? []) {
        const gameId = String(match.gameId ?? "").trim();
        const queueType = match.gameMode?.trim() || (Number.isFinite(match.queueId) ? String(match.queueId) : undefined);
        const teammates = (match.teammatePuuids ?? []).map(normPuuid);
        const opponents = (match.opponentPuuids ?? []).map(normPuuid);
        if (ownerKey === selfKey) {
          for (const key of teammates) {
            const target = targetPuuidByKey.get(key);
            if (target) recordShared(target, gameId, match.startedAt, "teammate", queueType);
          }
          for (const key of opponents) {
            const target = targetPuuidByKey.get(key);
            if (target) recordShared(target, gameId, match.startedAt, "opponent", queueType);
          }
        } else if (targetPuuidByKey.has(ownerKey)) {
          if (teammates.includes(selfKey)) {
            recordShared(player.puuid, gameId, match.startedAt, "teammate", queueType);
          } else if (opponents.includes(selfKey)) {
            recordShared(player.puuid, gameId, match.startedAt, "opponent", queueType);
          }
        }
      }
    }
  }

  if (!sharedByTarget.size) return snapshot;

  let changed = false;
  const teams = snapshot.teams.map((team) => ({
    ...team,
    players: team.players.map((player) => {
      const discovered = sharedByTarget.get(normPuuid(player.puuid));
      if (!discovered?.size) return player;
      const existing = player.encounterInfo;
      const mergedByGame = new Map<string, EncounteredGameRecord>();
      for (const game of existing?.recentGames ?? []) {
        mergedByGame.set(String(game.gameId), game);
      }
      let addedCount = 0;
      for (const [gameId, record] of discovered) {
        if (!mergedByGame.has(gameId)) {
          mergedByGame.set(gameId, record);
          addedCount += 1;
        }
      }
      if (!addedCount && existing?.total) return player;
      const sorted = [...mergedByGame.values()].sort((a, b) => b.encounteredAt - a.encounteredAt);
      const total = Math.max((existing?.total ?? 0) + addedCount, sorted.length);
      const lastMetAt = Math.max(existing?.lastMetAt ?? 0, sorted[0]?.encounteredAt ?? 0) || undefined;
      const nextSummary: EncounterSummary = {
        total,
        lastMetAt,
        recentGames: sorted.slice(0, 5),
      };
      changed = true;
      return { ...player, encounterInfo: nextSummary };
    }),
  }));

  return changed ? { ...snapshot, teams } : snapshot;
}
