import { runtimeWorkBudget, type RuntimeWorkBudget } from "./performance/RuntimeWorkBudget";

export type RequestPriority = "critical" | "interactive" | "prefetch" | "background" | "high" | "normal" | "low";

export type RequestScheduleOptions = {
  priority?: RequestPriority;
  signal?: AbortSignal;
  cache?: () => unknown;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
};

type PendingRequest = {
  key: string;
  priority: RequestPriority;
  sequence: number;
  run: (signal: AbortSignal) => Promise<unknown>;
  controller: AbortController;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
  started: boolean;
  removeAbortListener?: () => void;
};

const priorityWeight: Record<RequestPriority, number> = {
  critical: 7,
  interactive: 6,
  high: 3,
  normal: 2,
  prefetch: 1,
  low: 1,
  background: 0,
};

/**
 * 客户端共享请求调度闸门。
 *
 * 此处有意仅管理请求生命周期与在途去重，各业务域缓存仍由
 * 对应服务自行维护，避免过期的缓存策略渗透到写操作或实时
 * LCU 读取请求中。
 */
export class RequestScheduler {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly pending: PendingRequest[] = [];
  private active = 0;
  private sequence = 0;
  private consecutivePriorityStarts = 0;
  private deferredActive = 0;

  constructor(private readonly maxConcurrent = 8, private readonly budget?: RuntimeWorkBudget) {}

  resume() { this.drain(); }

  schedule<T>(
    key: string,
    run: (signal: AbortSignal) => Promise<T>,
    options: RequestScheduleOptions = {},
  ): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const cached = options.cache?.() as T | undefined;
    if (cached !== undefined) return Promise.resolve(cached);

    if (options.signal?.aborted) {
      return Promise.reject(options.signal.reason ?? abortError());
    }

    let resolveRequest!: (value: T | PromiseLike<T>) => void;
    let rejectRequest!: (reason?: unknown) => void;
    const promise = new Promise<T>((resolve, reject) => {
      resolveRequest = resolve;
      rejectRequest = reject;
    });
    const task: PendingRequest = {
      key,
      priority: options.priority ?? "normal",
      sequence: this.sequence++,
      run: (signal) => runWithPolicy(run, signal, options),
      controller: new AbortController(),
      resolve: (value) => resolveRequest(value as T),
      reject: rejectRequest,
      started: false,
    };

    if (options.signal) {
      const abort = () => {
        if (task.started) {
          task.controller.abort(options.signal?.reason ?? abortError());
          return;
        }
        this.removePending(task);
        this.inFlight.delete(key);
        task.reject(options.signal?.reason ?? abortError());
        this.drain();
      };
      options.signal.addEventListener("abort", abort, { once: true });
      task.removeAbortListener = () => options.signal?.removeEventListener("abort", abort);
    }

    this.inFlight.set(key, promise);
    this.pending.push(task);
    this.drain();
    return promise;
  }

  has(key: string): boolean {
    return this.inFlight.has(key);
  }

  cancel(key: string): void {
    const task = this.pending.find((item) => item.key === key);
    if (!task) return;
    this.removePending(task);
    this.inFlight.delete(key);
    task.reject(abortError());
    this.drain();
  }

  private drain(): void {
    while (this.active < this.maxConcurrent && this.pending.length) {
      this.pending.sort((left, right) =>
        priorityWeight[right.priority] - priorityWeight[left.priority] || left.sequence - right.sequence,
      );
      // 在短时突发高优请求后放行最早的前台任务，既保证用户交互
      // 即时响应，又防止连续高优先级请求导致战绩摘要与排行任务
      // 永久饥饿。
      const fairIndex = this.consecutivePriorityStarts >= 4
        ? this.pending.findIndex((item) => item.priority === "normal")
        : -1;
      const eligible = this.pending.findIndex(item => !isDeferred(item.priority)
        || this.deferredActive < (this.budget?.snapshot().deferredConcurrency ?? this.maxConcurrent));
      if (eligible < 0) break;
      const task = this.pending.splice(fairIndex >= 0 ? fairIndex : eligible, 1)[0];
      if (!task) return;
      if (task.controller.signal.aborted) {
        this.inFlight.delete(task.key);
        task.reject(task.controller.signal.reason ?? abortError());
        continue;
      }
      task.started = true;
      if (task.priority === "interactive" || task.priority === "critical" || task.priority === "high") {
        this.consecutivePriorityStarts += 1;
      } else {
        this.consecutivePriorityStarts = 0;
      }
      this.active += 1;
      if (isDeferred(task.priority)) this.deferredActive++;
      void Promise.resolve()
        .then(() => task.run(task.controller.signal))
        .then(task.resolve, task.reject)
        .finally(() => {
          task.removeAbortListener?.();
          this.active -= 1;
          if (isDeferred(task.priority)) this.deferredActive--;
          this.inFlight.delete(task.key);
          this.drain();
        });
    }
  }

  private removePending(task: PendingRequest): void {
    const index = this.pending.indexOf(task);
    if (index >= 0) this.pending.splice(index, 1);
    task.removeAbortListener?.();
  }
}

function abortError(): Error {
  return new DOMException("The request was aborted", "AbortError");
}

// 平衡十人实时对局并发吞吐与后台保护：保持后台任务让渡优先级，
// 同时放宽共享并发上限以消除对局身份、段位与摘要的排队阻塞。
export const requestScheduler = new RequestScheduler(12, runtimeWorkBudget);
runtimeWorkBudget.subscribe(() => requestScheduler.resume());

function isDeferred(priority: RequestPriority) {
  return priority === "prefetch" || priority === "background" || priority === "low";
}

async function runWithPolicy<T>(
  run: (signal: AbortSignal) => Promise<T>,
  taskSignal: AbortSignal,
  options: RequestScheduleOptions,
): Promise<T> {
  const retries = Math.max(0, Math.min(options.retries ?? 0, 2));
  for (let attempt = 0; ; attempt += 1) {
    const attemptController = new AbortController();
    const forwardAbort = () => {
      attemptController.abort(taskSignal.reason ?? abortError());
    };
    if (taskSignal.aborted) {
      forwardAbort();
    } else {
      taskSignal.addEventListener("abort", forwardAbort, { once: true });
    }
    try {
      return await withTimeout(
        run(attemptController.signal),
        attemptController.signal,
        options.timeoutMs,
        (reason) => attemptController.abort(reason),
      );
    } catch (error) {
      if (taskSignal.aborted || attempt >= retries || !isRetryableRequestError(error)) throw error;
      const delay = Math.max(0, options.retryDelayMs ?? 100 * (2 ** attempt) + Math.floor(Math.random() * 50));
      await new Promise<void>((resolve, reject) => {
        let abort = () => undefined;
        const cleanup = () => {
          globalThis.clearTimeout(timer);
          taskSignal.removeEventListener("abort", abort);
        };
        const timer = globalThis.setTimeout(() => {
          cleanup();
          resolve();
        }, delay);
        abort = () => {
          cleanup();
          reject(taskSignal.reason ?? abortError());
        };
        taskSignal.addEventListener("abort", abort, { once: true });
      });
    } finally {
      taskSignal.removeEventListener("abort", forwardAbort);
    }
  }
}

function isRetryableRequestError(error: unknown): boolean {
  const status = typeof error === "object" && error !== null && "status" in error
    ? Number(error.status) : 0;
  if (status) return [429, 502, 503, 504].includes(status);
  const message = error instanceof Error ? error.message : String(error);
  if (/\b(?:401|403|404)\b/.test(message)) return false;
  return error instanceof TypeError || /network|fetch|timeout|timed out|connection refused|ECONN/i.test(message);
}

async function withTimeout<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  timeoutMs?: number,
  onTimeout?: (reason: Error) => void,
): Promise<T> {
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    const cleanup = () => {
      if (timer !== undefined) globalThis.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanup();
      reject(signal.reason ?? abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }
    if (timeoutMs && timeoutMs > 0) {
      timer = globalThis.setTimeout(() => {
        const reason = new Error(`Request timed out after ${timeoutMs}ms`);
        onTimeout?.(reason);
        cleanup();
        reject(reason);
      }, timeoutMs);
    }
    promise.then(resolve, reject).finally(() => {
      cleanup();
    });
  });
}
