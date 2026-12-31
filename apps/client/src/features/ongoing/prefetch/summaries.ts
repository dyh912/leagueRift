import { filterStatsByQueue, saveSummaryCache } from "../ongoingSummaryCache";
import type { OngoingReadCache } from "../OngoingReadCache";
import type {
  CurrentGamePlayerStats,
  CurrentGameSnapshot,
  PlayerSummaryResult,
} from "@leaguerift/game-bridge";
import {
  getCurrentGamePlayerSummaries,
  getCurrentGamePlayerSummary,
} from "../../../bridge";
import type { OngoingAnalysisSettings } from "../ongoingSettings";
import {
  isEmptySummaryError,
  runPool,
  type PlayerSummaryPatch,
  type SnapshotListener,
} from "./snapshotHelpers";

const SUMMARY_CONCURRENCY = 5;
const DEEP_SUMMARY_CONCURRENCY = 4;

/** 摘要预取器访问主服务状态与缓存的上下文契约 */
export interface SummaryPrefetchContext {
  getSnapshot(): CurrentGameSnapshot | undefined;
  getRefreshId(): number;
  getSnapshotKey(): string;
  getSummaryPlatform(): string | undefined;
  getSummaryCachePlatform(): string | undefined;
  getSummaryQueueTag(): string | undefined;
  getSummaryTtlMs(): number;
  getVisibleMatchCount(puuid: string): number;
  getAbortSignal(): AbortSignal;
  summaryReads: OngoingReadCache<CurrentGamePlayerStats>;
  deepSummaryReads: OngoingReadCache<void>;
  fastSummaryReads: OngoingReadCache<PlayerSummaryResult>;
  isRetrying(puuid: string): boolean;
  updatePlayerSummary(puuid: string, result: PlayerSummaryPatch, onSnapshot: SnapshotListener): void;
  logStage(snapshot: CurrentGameSnapshot, startedAt: number, stage: string): void;
}

/** 批量或并发预取首屏快速战绩摘要 */
export async function prefetchSummaries(
  ctx: SummaryPrefetchContext,
  {
    puuids,
    matchCount,
    queueId,
    queueScope,
    refreshId,
    snapshotKey,
    startedAt,
    onSnapshot,
    signal,
  }: {
    puuids: string[];
    matchCount: number;
    queueId?: number;
    queueScope: OngoingAnalysisSettings["queueScope"];
    refreshId: number;
    snapshotKey: string;
    startedAt: number;
    onSnapshot: SnapshotListener;
    signal: AbortSignal;
  },
): Promise<void> {
  if (!puuids.length) {
    const current = ctx.getSnapshot();
    if (current) ctx.logStage(current, startedAt, "summary-cache");
    return;
  }

  puuids = puuids.filter((puuid) => !ctx.isRetrying(puuid));

  let firstSummaryLogged = false;
  const publishResult = (puuid: string, result: PlayerSummaryResult) => {
    if (ctx.isRetrying(puuid) || signal.aborted || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
    if (result.success && result.summary) {
      const stats = result.summary;
      ctx.updatePlayerSummary(puuid, { stats: filterStatsByQueue(stats, queueId, queueScope), requestedCount: matchCount }, onSnapshot);
      saveSummaryCache(puuid, matchCount, stats, ctx.getSummaryCachePlatform(), ctx.getSummaryQueueTag());
      if (!firstSummaryLogged) {
        firstSummaryLogged = true;
        console.info("[perf][ongoing]", `ongoing.fast-summary.first.ms=${Math.round(performance.now() - startedAt)}`);
      }
    } else {
      const message = result.error ?? "战绩读取失败";
      ctx.updatePlayerSummary(puuid, { error: message, empty: isEmptySummaryError(message) }, onSnapshot);
    }
  };
  // 桌面批量命令在整组完成后才返回。每个玩家独立占一个并发位，共享同一场的在途读取。
  await runPool(puuids, SUMMARY_CONCURRENCY, async (puuid) => {
    if (ctx.isRetrying(puuid) || signal.aborted || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
    try {
      const platform = ctx.getSummaryPlatform();
      const queueTag = ctx.getSummaryQueueTag();
      const key = `${refreshId}:${snapshotKey}:${platform ?? "local"}:${queueTag ?? "all"}:${puuid}:${matchCount}`;
      const result = await ctx.fastSummaryReads.read(key, 30_000, async () => {
        if (ctx.isRetrying(puuid) || signal.aborted) throw new DOMException("Stale game read", "AbortError");
        ctx.updatePlayerSummary(puuid, { status: "loading" }, onSnapshot);
        if (typeof getCurrentGamePlayerSummaries !== "function") {
          return { puuid, success: true, summary: await loadSummary(ctx, puuid, matchCount) };
        }
        const rows = await getCurrentGamePlayerSummaries([puuid], matchCount, platform, signal, queueTag);
        const row = rows.find((entry) => entry.puuid === puuid);
        if (!row) throw new Error("战绩响应缺少该玩家");
        return row;
      });
      publishResult(puuid, result);
    } catch (error) {
      publishResult(puuid, { puuid, success: false, error: error instanceof Error ? error.message : String(error) });
    }
  });

  if (signal.aborted || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
  const current = ctx.getSnapshot();
  if (current) {
    ctx.logStage(current, startedAt, "summary-complete");
    if (import.meta.env.DEV) {
      console.info("[perf][ongoing]", `ongoing.fast-summary.all.ms=${Math.round(performance.now() - startedAt)}`);
    }
  }
}

/** 在浏览器空闲时延后调度大样本深度战绩摘要拉取 */
export function scheduleDeepSummaries(
  ctx: SummaryPrefetchContext,
  options: {
    puuids: string[];
    matchCount: number;
    queueId?: number;
    queueScope: OngoingAnalysisSettings["queueScope"];
    refreshId: number;
    snapshotKey: string;
    onSnapshot: SnapshotListener;
  },
): void {
  const signal = ctx.getAbortSignal();
  const run = () => {
    if (signal.aborted || options.refreshId !== ctx.getRefreshId() || options.snapshotKey !== ctx.getSnapshotKey()) return;
    void prefetchDeepSummaries(ctx, options);
  };
  if (typeof window !== "undefined" && "requestIdleCallback" in window) {
    (window as Window & { requestIdleCallback: (callback: () => void, options?: { timeout: number }) => number })
      .requestIdleCallback(run, { timeout: 250 });
  } else {
    setTimeout(run, 50);
  }
}

async function prefetchDeepSummaries(
  ctx: SummaryPrefetchContext,
  {
    puuids,
    matchCount,
    queueId,
    queueScope,
    refreshId,
    snapshotKey,
    onSnapshot,
  }: {
    puuids: string[];
    matchCount: number;
    queueId?: number;
    queueScope: OngoingAnalysisSettings["queueScope"];
    refreshId: number;
    snapshotKey: string;
    onSnapshot: SnapshotListener;
  },
): Promise<void> {
  const startedAt = performance.now();
  await runPool(puuids, DEEP_SUMMARY_CONCURRENCY, async (puuid) => {
    const isCurrent = () => !ctx.isRetrying(puuid) && !ctx.getAbortSignal().aborted
      && refreshId === ctx.getRefreshId() && snapshotKey === ctx.getSnapshotKey();
    if (!isCurrent()) return;
    try {
      const key = `${refreshId}:${snapshotKey}:${puuid}:${matchCount}`;
      await ctx.deepSummaryReads.read(key, ctx.getSummaryTtlMs(), async () => {
        if (!isCurrent()) return;
        ctx.updatePlayerSummary(puuid, { deepLoading: true }, onSnapshot);
        const stats = await loadSummary(ctx, puuid, matchCount);
        if (!isCurrent()) return;
        const filtered = filterStatsByQueue(stats, queueId, queueScope);
        // 无标签回退可能混入其他队列，不允许较短的样本覆盖首屏和缓存。
        if ((filtered?.recent.length ?? 0) < ctx.getVisibleMatchCount(puuid)) {
          ctx.updatePlayerSummary(puuid, { deepLoading: false, deepError: "补充战绩未返回完整样本" }, onSnapshot);
          return;
        }
        ctx.updatePlayerSummary(puuid, { stats: filtered, requestedCount: matchCount }, onSnapshot);
        saveSummaryCache(puuid, matchCount, stats, ctx.getSummaryCachePlatform(), ctx.getSummaryQueueTag());
      });
    } catch (error) {
      if (isCurrent()) {
        const message = error instanceof Error ? error.message : String(error);
        ctx.updatePlayerSummary(puuid, { deepLoading: false, deepError: message }, onSnapshot);
      }
    }
  });
  if (import.meta.env.DEV) {
    console.info("[perf][ongoing]", `ongoing.deep-summary.all.ms=${Math.round(performance.now() - startedAt)}`);
  }
}

function loadSummary(
  ctx: SummaryPrefetchContext,
  puuid: string,
  matchCount: number,
): Promise<CurrentGamePlayerStats> {
  const platform = ctx.getSummaryPlatform();
  const queueTag = ctx.getSummaryQueueTag();
  const key = `${ctx.getSnapshotKey()}:${platform ?? "local"}:${queueTag ?? "all"}:${puuid}:${matchCount}`;
  const signal = ctx.getAbortSignal();
  return ctx.summaryReads.read(key, ctx.getSummaryTtlMs(), () => {
    if (signal.aborted) throw new DOMException("Stale game read", "AbortError");
    if (queueTag) {
      return getCurrentGamePlayerSummary(puuid, matchCount, 0, platform, queueTag);
    }
    return platform
      ? getCurrentGamePlayerSummary(puuid, matchCount, 0, platform)
      : getCurrentGamePlayerSummary(puuid, matchCount, 0);
  });
}
