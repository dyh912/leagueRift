import { RequestScheduler, requestScheduler, type RequestPriority } from "../request-scheduler";
import { recordBridgeRequest } from "../diagnostics/DiagnosticsRequestMetrics";

export interface CoordinatedRequest<T> {
  key: string;
  task: (signal: AbortSignal) => Promise<T>;
  signal?: AbortSignal;
  priority?: RequestPriority;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  cache?: () => T | undefined;
  /** 面向突发读取的小型可选缓存；权威缓存仍归各业务领域自行管理。 */
  cacheTtlMs?: number;
}

export interface RequestCoordinatorStats {
  activeRequests: number;
  dedupedRequests: number;
  cacheHits: number;
  startedRequests: number;
  completedRequests: number;
  failedRequests: number;
}

interface Flight<T> {
  key: string;
  promise: Promise<T>;
  controller: AbortController;
  waiters: number;
}

/** 协调多方调用，避免某个页面的 AbortSignal 误取消其他页面的共享请求。 */
export class RequestCoordinator {
  private readonly flights = new Map<string, Flight<unknown>>();
  private readonly memory = new Map<string, { value: unknown; expiresAt: number }>();
  private sequence = 0;
  private dedupedRequests = 0;
  private cacheHits = 0;
  private startedRequests = 0;
  private completedRequests = 0;
  private failedRequests = 0;

  constructor(private readonly scheduler: RequestScheduler = requestScheduler) {}

  run<T>(options: CoordinatedRequest<T>): Promise<T> {
    if (options.signal?.aborted) return Promise.reject(options.signal.reason ?? abortError());
    const existing = this.flights.get(options.key) as Flight<T> | undefined;
    if (existing) {
      this.dedupedRequests += 1;
      return this.join(existing, options.signal);
    }
    const cached = this.memory.get(options.key);
    if (cached && cached.expiresAt > Date.now()) {
      this.cacheHits += 1;
      recordBridgeRequest(options.key, 0, true, true);
      this.memory.delete(options.key);
      this.memory.set(options.key, cached);
      return Promise.resolve(cached.value as T);
    }
    if (cached) this.memory.delete(options.key);
    const domainCached = options.cache?.();
    if (domainCached !== undefined) {
      this.cacheHits += 1;
      recordBridgeRequest(options.key, 0, true, true);
      return Promise.resolve(domainCached);
    }
    const controller = new AbortController();
    const startedAt = performance.now();
    this.startedRequests += 1;
    const promise = this.scheduler.schedule(
      `coordinated:${this.sequence++}:${options.key}`,
      options.task,
      {
        priority: options.priority,
        signal: controller.signal,
        timeoutMs: options.timeoutMs,
        retries: options.retries,
        retryDelayMs: options.retryDelayMs,
      },
    );
    const flight: Flight<T> = { key: options.key, promise, controller, waiters: 0 };
    this.flights.set(options.key, flight);
    // 同时挂载成功与失败分支，避免被放弃的在途请求成为未处理的 Promise 拒绝。
    void promise.then(
      (value) => {
        this.completedRequests += 1;
        recordBridgeRequest(options.key, performance.now() - startedAt, true);
        if (options.cacheTtlMs && options.cacheTtlMs > 0) {
          this.memory.delete(options.key);
          this.memory.set(options.key, { value, expiresAt: Date.now() + options.cacheTtlMs });
          while (this.memory.size > 128) this.memory.delete(this.memory.keys().next().value!);
        }
        if (this.flights.get(options.key) === flight) this.flights.delete(options.key);
      },
      () => {
        this.failedRequests += 1;
        recordBridgeRequest(options.key, performance.now() - startedAt, false);
        if (this.flights.get(options.key) === flight) this.flights.delete(options.key);
      },
    );
    return this.join(flight, options.signal);
  }

  stats(): RequestCoordinatorStats {
    return {
      activeRequests: this.flights.size,
      dedupedRequests: this.dedupedRequests,
      cacheHits: this.cacheHits,
      startedRequests: this.startedRequests,
      completedRequests: this.completedRequests,
      failedRequests: this.failedRequests,
    };
  }

  clearMemory(): void {
    this.memory.clear();
  }

  private join<T>(flight: Flight<T>, signal?: AbortSignal): Promise<T> {
    flight.waiters += 1;
    if (!signal) {
      return flight.promise.then(
        (value) => { flight.waiters -= 1; return value; },
        (error) => { flight.waiters -= 1; throw error; },
      );
    }
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = () => {
        if (settled) return false;
        settled = true;
        signal.removeEventListener("abort", abort);
        flight.waiters -= 1;
        return true;
      };
      const abort = () => {
        if (!finish()) return;
        if (flight.waiters === 0) {
          if (this.flights.get(flight.key) === flight) this.flights.delete(flight.key);
          flight.controller.abort(signal.reason ?? abortError());
        }
        reject(signal.reason ?? abortError());
      };
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      void flight.promise.then(
        (value) => { if (finish()) resolve(value); },
        (error) => { if (finish()) reject(error); },
      );
    });
  }
}

function abortError(): DOMException {
  return new DOMException("The request was aborted", "AbortError");
}

export const requestCoordinator = new RequestCoordinator();
