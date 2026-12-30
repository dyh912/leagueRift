import { clearUpdateActivityCleanup, isPreparingUpdateInstall, setUpdateActivityCleanup } from "./updateActivity";
import { registerDesktopActivity } from "../../performance/DesktopPerformanceMonitor";

/** 定时器生命周期仍归调用方所有；更新准备阶段会等待其当前任务结束。 */
export function startUpdateAwareInterval(source: string, callback: () => void | Promise<unknown>, intervalMs: number): () => void {
  let disposed = false;
  let timer: number | undefined;
  let releaseInterval: (() => void) | undefined;
  let pending: Promise<unknown> | undefined;
  const start = () => {
    if (disposed) return;
    releaseInterval = registerDesktopActivity("activeIntervals");
    timer = window.setInterval(() => {
      if (pending || isPreparingUpdateInstall()) return;
      pending = Promise.resolve().then(callback).catch(() => undefined).finally(() => { pending = undefined; });
    }, intervalMs);
  };
  const stop = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    releaseInterval?.();
    releaseInterval = undefined;
  };
  setUpdateActivityCleanup(source, async () => {
    stop();
    await pending;
    return start;
  });
  start();
  return () => { disposed = true; stop(); clearUpdateActivityCleanup(source); };
}
