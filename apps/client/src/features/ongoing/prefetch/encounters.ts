import type {
  CurrentGameSnapshot,
  EncounterSummary,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  getEncounterSummary,
  getFriendMatchHistory,
  recordEncounteredGames,
  syncEncounterGameflow,
} from "../../../bridge";
import {
  encounterPersistenceInput,
  resolveEncounteredGames,
} from "../../encounters/resolveEncounteredGames";
import type { OngoingReadCache } from "../OngoingReadCache";
import { runPool, snapshotPlayers, type SnapshotListener } from "./snapshotHelpers";

const ENCOUNTER_HISTORY_TTL_MS = 10 * 60_000;

/** 遭遇记录预取器访问主服务状态与缓存的上下文契约 */
export interface EncounterPrefetchContext {
  getSnapshot(): CurrentGameSnapshot | undefined;
  getSnapshotKey(): string;
  getAbortSignal(): AbortSignal;
  encounterSummaryInFlight: Map<string, Promise<EncounterSummary>>;
  encounterSummaryCache: Map<string, { summary: EncounterSummary; expiresAt: number }>;
  encounterHistoryReads: OngoingReadCache<RecentMatch[]>;
  updateEncounterSummary(
    targetPuuid: string,
    summary: EncounterSummary,
    snapshotKey: string,
    onSnapshot: SnapshotListener,
  ): void;
}

/** 同步当前实况对局的参战成员到本机遭遇记录流转器 */
export function syncEncounterFlow(identity: CurrentGameSnapshot, previous?: CurrentGameSnapshot): void {
  if (typeof syncEncounterGameflow !== "function") return;
  const source = identity.teams.flatMap((team) => team.players).length ? identity : previous;
  const selfPuuid = identity.localPuuid || source?.localPuuid;
  const gameId = identity.gameId ?? source?.gameId;
  const region = identity.region ?? source?.region;
  const platformId = identity.platformId ?? source?.platformId;
  if (!source || !selfPuuid || !gameId || !region || !platformId) return;
  const participants = source.teams.flatMap((team) => team.players
    .filter((player) => player.puuid && !player.puuid.startsWith("unknown-"))
    .map((player) => ({ puuid: player.puuid, teamId: player.teamId || team.id })));
  if (!participants.some((participant) => participant.puuid === selfPuuid)) return;
  void syncEncounterGameflow({
    phase: identity.phase,
    gameId,
    selfPuuid,
    region,
    platformId,
    queueType: identity.queueName ?? identity.gameMode,
    participants,
  }).catch(() => undefined);
}

/** 从本机数据库批量预取同局其他玩家的历史遭遇摘要 */
export async function prefetchEncounterSummaries(
  ctx: EncounterPrefetchContext,
  snapshot: CurrentGameSnapshot,
  snapshotKey: string,
  onSnapshot: SnapshotListener,
): Promise<void> {
  const signal = ctx.getAbortSignal();
  if (typeof getEncounterSummary !== "function" || !snapshot.localPuuid || signal.aborted) return;
  const targets = snapshot.teams
    .flatMap((team) => team.players)
    .map((player) => player.puuid)
    .filter(
      (puuid, index, values) =>
        puuid && puuid !== snapshot.localPuuid && !puuid.startsWith("unknown-") && values.indexOf(puuid) === index,
    );
  await runPool(targets, 3, async (targetPuuid) => {
    if (snapshotKey !== ctx.getSnapshotKey() || signal.aborted) return;
    const key = `${snapshot.localPuuid}:${targetPuuid}`;
    const cached = ctx.encounterSummaryCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      ctx.updateEncounterSummary(targetPuuid, cached.summary, snapshotKey, onSnapshot);
      return;
    }
    let request = ctx.encounterSummaryInFlight.get(key);
    if (!request) {
      request = getEncounterSummary(snapshot.localPuuid, targetPuuid)
        .then((summary) => {
          ctx.encounterSummaryCache.set(key, { summary, expiresAt: Date.now() + 60_000 });
          return summary;
        })
        .finally(() => ctx.encounterSummaryInFlight.delete(key));
      ctx.encounterSummaryInFlight.set(key, request);
    }
    try {
      const startedAt = performance.now();
      const summary = await request;
      ctx.updateEncounterSummary(targetPuuid, summary, snapshotKey, onSnapshot);
      if (import.meta.env.DEV) {
        console.info("[perf][encounter]", `encounter.summary.ms=${Math.round(performance.now() - startedAt)}`);
      }
    } catch {
      // 遭遇记录仅作为辅助增强，不得影响实时对局面板。
    }
  });
}

/** 通过低优先级读取对方近期战绩动态补充历史同局相遇记录并异步落库 */
export async function prefetchDynamicEncounters(
  ctx: EncounterPrefetchContext,
  snapshot: CurrentGameSnapshot,
  snapshotKey: string,
  matchCount: number,
  onSnapshot: SnapshotListener,
): Promise<void> {
  const signal = ctx.getAbortSignal();
  if (!snapshot.localPuuid || signal.aborted) return;
  const targets = snapshot.teams
    .flatMap((team) => team.players)
    .map((player) => player.puuid)
    .filter((puuid, index, values) => puuid
      && puuid !== snapshot.localPuuid
      && !puuid.startsWith("unknown-")
      && values.indexOf(puuid) === index);
  await runPool(targets, 3, async (targetPuuid) => {
    if (snapshotKey !== ctx.getSnapshotKey() || signal.aborted) return;
    try {
      const history = await loadEncounterHistory(
        ctx,
        targetPuuid,
        matchCount,
        snapshot.platformId ?? snapshot.region,
      );
      if (snapshotKey !== ctx.getSnapshotKey() || signal.aborted) return;
      const currentPlayer = snapshotPlayers(ctx.getSnapshot()).find((player) => player.puuid === targetPuuid);
      const resolved = resolveEncounteredGames({
        selfPuuid: snapshot.localPuuid,
        targetPuuid,
        savedGames: currentPlayer?.encounterInfo?.recentGames ?? [],
        histories: history,
        region: snapshot.region ?? snapshot.platformId ?? "unknown",
        platformId: snapshot.platformId ?? "unknown",
      });
      if (!resolved.total) return;
      ctx.updateEncounterSummary(targetPuuid, {
        lastMetAt: resolved.lastMetAt,
        total: resolved.total,
        recentGames: resolved.games.slice(0, 5).map((game) => game.record),
      }, snapshotKey, onSnapshot);
      const inputs = resolved.newGames
        .map(encounterPersistenceInput)
        .filter((input): input is NonNullable<ReturnType<typeof encounterPersistenceInput>> => Boolean(input));
      if (inputs.length) void recordEncounteredGames(inputs).catch(() => undefined);
    } catch {
      // 当该玩家的历史战绩接口不可用（包括不支持的跨区查询）时，
      // 已保存的遭遇记录仍可正常使用。
    }
  });
}

function loadEncounterHistory(
  ctx: EncounterPrefetchContext,
  puuid: string,
  matchCount: number,
  platformId?: string,
): Promise<RecentMatch[]> {
  const key = `${ctx.getSnapshotKey()}:${platformId ?? ""}:${puuid}:${matchCount}`;
  const signal = ctx.getAbortSignal();
  return ctx.encounterHistoryReads.read(key, ENCOUNTER_HISTORY_TTL_MS, () => {
    if (signal.aborted) throw new DOMException("Stale game read", "AbortError");
    return getFriendMatchHistory(puuid, 0, matchCount, platformId, signal, "low")
      .then((page) => page.matches.slice(0, matchCount));
  });
}
