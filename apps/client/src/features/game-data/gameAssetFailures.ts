/** 本次运行中仅在图片间共享确定性的 HTTP 失败结果。 */
export const failedGameAssetUrls = new Set<string>();
const probes = new Map<string, Promise<void>>();
const stableFailureStatuses = new Set([400, 403, 404]);
const listeners = new Set<() => void>();
let revision = 0;
let resetEpoch = 0;
export const getGameAssetFailureRevision = () => revision;
export const getGameAssetResetEpoch = () => resetEpoch;
export function subscribeGameAssetFailures(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function rememberFailure(url: string): void {
  if (failedGameAssetUrls.has(url)) return;
  failedGameAssetUrls.add(url);
  revision++;
  listeners.forEach((listener) => listener());
}

export function reportGameAssetFailure(url: string): Promise<void> {
  if (failedGameAssetUrls.has(url)) return Promise.resolve();
  try {
    new URL(url, typeof location === "undefined" ? "http://localhost" : location.href);
  } catch {
    rememberFailure(url);
    return Promise.resolve();
  }
  const pending = probes.get(url);
  if (pending) return pending;
  // <img>.onError 不会暴露 HTTP 状态码，绝不能仅凭该事件就将 URL 加入黑名单：
  // LCU 可能正在启动或暂时断开，仅通过响应头探测确认状态。
  const controller = new AbortController();
  const epoch = resetEpoch;
  const timer = setTimeout(() => controller.abort(), 2500);
  const probe = fetch(url, { method: "HEAD", signal: controller.signal })
    .then((response) => {
      if (epoch === resetEpoch && stableFailureStatuses.has(response.status)) rememberFailure(url);
    })
    .catch(() => { /* 网络/CORS/503 类失败必须保持可恢复状态。 */ })
    .finally(() => { clearTimeout(timer); if (probes.get(url) === probe) probes.delete(url); });
  probes.set(url, probe);
  return probe;
}

export function resetGameAssetFailures(): void {
  failedGameAssetUrls.clear();
  probes.clear();
  resetEpoch++;
  revision++;
  listeners.forEach((listener) => listener());
}
