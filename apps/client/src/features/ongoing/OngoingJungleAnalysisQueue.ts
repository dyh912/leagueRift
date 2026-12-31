type QueuedTask<T> = {
  key: string;
  run: () => Promise<T>;
  onSuccess: (value: T) => void;
  onError: (error: unknown) => void;
};

/**
 * 将按需打野历史分析任务隔离在实时玩家摘要并发池之外；任务按
 * 玩家样本标识去重，确保重复打开同一浮层不会发起二次
 * 详情或时间线拉取。
 */
export class OngoingJungleAnalysisQueue {
  private readonly pending: Array<QueuedTask<unknown>> = [];
  private readonly activeKeys = new Set<string>();
  private running = 0;

  constructor(private readonly concurrency = 2) {}

  enqueue<T>(task: QueuedTask<T>): boolean {
    if (this.activeKeys.has(task.key)) return false;
    this.activeKeys.add(task.key);
    this.pending.push(task as QueuedTask<unknown>);
    this.drain();
    return true;
  }

  clear(): void {
    this.pending.splice(0, this.pending.length);
    this.activeKeys.clear();
  }

  private drain(): void {
    while (this.running < this.concurrency && this.pending.length) {
      const task = this.pending.shift();
      if (!task) return;
      this.running += 1;
      void task.run()
        .then(task.onSuccess)
        .catch(task.onError)
        .finally(() => {
          this.running -= 1;
          this.activeKeys.delete(task.key);
          this.drain();
        });
    }
  }
}

/**
 * 调度峡谷详情与时间线分析时，不轻信轻量摘要中的位置字段。
 * Akari 会从完整参与者详情中解析分路；在换位或重开对局后，
 * LCU/SGP 历史摘要中的位置字段可能已过时。
 */
export function ongoingJungleDetailIds(matches: RecentMatch[], limit = JUNGLE_MAX_DETAIL_COUNT): string[] {
  return jungleDetailIdsFromMatches(matches, Math.min(JUNGLE_MAX_DETAIL_COUNT, Math.max(0, limit)));
}
import type { RecentMatch } from "@leaguerift/game-bridge";
import { jungleDetailIdsFromMatches } from "../matches/jungleAnalysisRuntime";
import { JUNGLE_MAX_DETAIL_COUNT } from "../matches/jungleSampling";
