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

const SUMMARY_CONCURRENCY = 4;

/** 摘要预取器访问主服务状态与缓存的上下文契约 */
export interface SummaryPrefetchContext {
  getSnapshot(): CurrentGameSnapshot | undefined;
  getRefreshId(): number;
  getSnapshotKey(): string;
  getSummaryPlatform(): string | undefined;
  getSummaryCachePlatform(): string | undefined;
  getSummaryTtlMs(): number;
  getAbortSignal(): AbortSignal;
  summaryReads: OngoingReadCache<CurrentGamePlayerStats>;
  deepSummaryReads: OngoingReadCache<void>;
  fastSummaryReads: OngoingReadCache<PlayerSummaryResult[]>;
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

  for (const puuid of puuids) ctx.updatePlayerSummary(puuid, { status: "loading" }, onSnapshot);

  const batchStartedAt = performance.now();
  let firstSummaryLogged = false;
  const publishResult = (puuid: string, result: PlayerSummaryResult | undefined) => {
    if (signal.aborted || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
    if (result?.success && result.summary) {
      const stats = result.summary;
      ctx.updatePlayerSummary(puuid, { stats: filterStatsByQueue(stats, queueId, queueScope) }, onSnapshot);
      saveSummaryCache(puuid, matchCount, stats, ctx.getSummaryCachePlatform());
      if (!firstSummaryLogged) {
        firstSummaryLogged = true;
        console.info("[perf][ongoing]", `ongoing.fast-summary.first.ms=${Math.round(performance.now() - startedAt)}`);
      }
    } else {
      const message = result?.error ?? "Current-game summary is empty";
      ctx.updatePlayerSummary(puuid, { error: message, empty: isEmptySummaryError(message) }, onSnapshot);
    }
  };
  if (typeof getCurrentGamePlayerSummaries === "function") {
    const batches = Array.from(
      { length: Math.ceil(puuids.length / 3) },
      (_, index) => puuids.slice(index * 3, index * 3 + 3),
    );
    await runPool(batches, 1, async (batch) => {
      if (signal.aborted) return;
      try {
        const platform = ctx.getSummaryPlatform();
        const key = `${snapshotKey}:${platform ?? "local"}:${batch.join(",")}:${matchCount}`;
        const results = await ctx.fastSummaryReads.read(key, 30_000, () => {
          if (signal.aborted) throw new DOMException("Stale game read", "AbortError");
          return getCurrentGamePlayerSummaries(batch, matchCount, platform, signal);
        });
        const byPuuid = new Map(results.map((result) => [result.puuid, result]));
        for (const puuid of batch) {
          publishResult(puuid, byPuuid.get(puuid));
          if (import.meta.env.DEV) {
            console.info("[perf][ongoing]", `ongoing.player-summary.ms=${Math.round(performance.now() - batchStartedAt)} batch=3`);
          }
        }
      } catch (error) {
        for (const puuid of batch) {
          publishResult(puuid, {
            puuid,
            success: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    });
  } else {
    // 在桌面桥接逐步切换批处理命令期间，保持浏览器与测试
    // 桥接的兼容性。
    await runPool(puuids, SUMMARY_CONCURRENCY, async (puuid) => {
      if (signal.aborted || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
      try {
        const stats = await loadSummary(ctx, puuid, matchCount);
        publishResult(puuid, { puuid, success: true, summary: stats });
      } catch (error) {
        publishResult(puuid, {
          puuid,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  }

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
  await runPool(puuids, 2, async (puuid) => {
    if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
    try {
      const key = `${refreshId}:${snapshotKey}:${puuid}:${matchCount}`;
      await ctx.deepSummaryReads.read(key, ctx.getSummaryTtlMs(), async () => {
        if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
        const stats = await loadSummary(ctx, puuid, matchCount);
        if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
        ctx.updatePlayerSummary(puuid, {
          stats: filterStatsByQueue(stats, queueId, queueScope),
        }, onSnapshot);
        saveSummaryCache(puuid, matchCount, stats, ctx.getSummaryCachePlatform());
      });
    } catch {
      // 快速摘要已可展示；深度采样按尽力原则执行。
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
  const key = `${ctx.getSnapshotKey()}:${platform ?? "local"}:${puuid}:${matchCount}`;
  const signal = ctx.getAbortSignal();
  return ctx.summaryReads.read(key, ctx.getSummaryTtlMs(), () => {
    if (signal.aborted) throw new DOMException("Stale game read", "AbortError");
    return platform
      ? getCurrentGamePlayerSummary(puuid, matchCount, 0, platform)
      : getCurrentGamePlayerSummary(puuid, matchCount, 0);
  });
}
