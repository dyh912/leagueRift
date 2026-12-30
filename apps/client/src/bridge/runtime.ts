import type { RequestPriority } from "../request-scheduler";
import { requestCoordinator } from "../request/RequestCoordinator";

/** 是否运行在 Tauri Windows 桌面端运行时内 */
export const isTauri = "__TAURI_INTERNALS__" in window;

/** 开发态浏览器降级访问本地 API 的默认基地址 */
export const localApiBase = import.meta.env.VITE_LOCAL_API_BASE ?? "http://127.0.0.1:8787";

/** 桥接请求调度扩展选项 */
export type ScheduleOptions<T> = {
  signal?: AbortSignal;
  cache?: () => T | undefined;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  cacheTtlMs?: number;
};

/** 开发模式下输出桥接耗时日志 */
export function perfLog(scope: string, message: string): void {
  if (import.meta.env.DEV) console.info(`[perf][${scope}]`, message);
}

/** 通过统一请求协调器执行去重、优先级排队与缓存调度 */
export function schedule<T>(
  key: string,
  run: (signal: AbortSignal) => Promise<T>,
  priority: RequestPriority = "normal",
  options: ScheduleOptions<T> = {},
): Promise<T> {
  return requestCoordinator.run({ key, task: run, priority, ...options });
}
