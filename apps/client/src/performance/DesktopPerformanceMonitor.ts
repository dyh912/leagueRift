export type PerformanceTier = "high" | "balanced" | "low";
export type DesktopPerformanceActivity =
  | "activeIntervals"
  | "activeTimeouts"
  | "activeSubscriptions"
  | "activeAnimationFrames"
  | "activeGwenRenderers";

export interface DesktopPerformanceSnapshot {
  tier: PerformanceTier;
  visibilityState: DocumentVisibilityState | "unavailable";
  webView2Runtime: string | "unavailable";
  webGlVendor?: string;
  webGlRenderer?: string;
  hardwareConcurrency: number;
  devicePixelRatio: number;
  screenResolution: string;
  canvasResolution?: string;
  contextLost: boolean;
  contextLostCount: number;
  longTaskCount: number;
  activity: Record<DesktopPerformanceActivity, number>;
}

export interface FrameWindowStats {
  fps: number;
  averageFrameTimeMs: number;
  p95FrameTimeMs: number;
  maxFrameTimeMs: number;
  sampleCount: number;
}

const isDevelopment = import.meta.env.DEV;
const startupStartedAt = typeof performance === "undefined" ? 0 : performance.now();
const activityCounts: Record<DesktopPerformanceActivity, number> = {
  activeIntervals: 0,
  activeTimeouts: 0,
  activeSubscriptions: 0,
  activeAnimationFrames: 0,
  activeGwenRenderers: 0,
};
const latestFrames = new Map<string, FrameWindowStats>();
let performanceTier: PerformanceTier = "balanced";
let longTaskCount = 0;
let contextLost = false;
let contextLostCount = 0;
let rendererInfo: Pick<DesktopPerformanceSnapshot, "webGlVendor" | "webGlRenderer" | "canvasResolution"> = {};
let monitorStarted = false;

if (isDevelopment && typeof performance !== "undefined") {
  performance.mark("leaguerift:startup:module-loaded");
}

export function markDesktopPerformance(phase: string, milestone: string, detail?: Record<string, unknown>): void {
  if (!isDevelopment || typeof performance === "undefined") return;
  const name = `leaguerift:${phase}:${milestone}`;
  performance.mark(name);
  const elapsedMs = Math.round(performance.now() - startupStartedAt);
  console.info(`[perf][${phase}]`, { milestone, elapsedMs, ...detail });
}

export function measureDesktopPerformance(
  phase: string,
  measureName: string,
  startMark: string,
  endMark: string,
  detail?: Record<string, unknown>,
): number | undefined {
  if (!isDevelopment || typeof performance === "undefined") return undefined;
  try {
    const measure = performance.measure(`leaguerift:${phase}:${measureName}`, startMark, endMark);
    console.info(`[perf][${phase}]`, { measure: measureName, durationMs: Math.round(measure.duration * 100) / 100, ...detail });
    return measure.duration;
  } catch {
    return undefined;
  }
}

export function registerDesktopActivity(kind: DesktopPerformanceActivity): () => void {
  activityCounts[kind] += 1;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    activityCounts[kind] = Math.max(0, activityCounts[kind] - 1);
  };
}

export function scheduleTrackedTimeout(callback: () => void, delayMs: number): () => void {
  const release = registerDesktopActivity("activeTimeouts");
  const handle = window.setTimeout(() => {
    release();
    callback();
  }, delayMs);
  return () => {
    window.clearTimeout(handle);
    release();
  };
}

export function scheduleTrackedIdleTask(callback: () => void, delayMs = 0, idleTimeoutMs = 1_200): () => void {
  let idleHandle: number | undefined;
  let releaseIdle: (() => void) | undefined;
  const cancelDelay = scheduleTrackedTimeout(() => {
    if (!("requestIdleCallback" in window)) {
      callback();
      return;
    }
    const idleWindow = window as Window & {
      requestIdleCallback: (task: () => void, options?: { timeout: number }) => number;
    };
    releaseIdle = registerDesktopActivity("activeSubscriptions");
    idleHandle = idleWindow.requestIdleCallback(() => {
      releaseIdle?.();
      releaseIdle = undefined;
      callback();
    }, { timeout: idleTimeoutMs });
  }, delayMs);
  return () => {
    cancelDelay();
    if (idleHandle !== undefined) {
      (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idleHandle);
    }
    releaseIdle?.();
  };
}

export function summarizeFrameWindow(frameTimesMs: readonly number[]): FrameWindowStats {
  if (frameTimesMs.length === 0) {
    return { fps: 0, averageFrameTimeMs: 0, p95FrameTimeMs: 0, maxFrameTimeMs: 0, sampleCount: 0 };
  }
  const sorted = [...frameTimesMs].sort((left, right) => left - right);
  const averageFrameTimeMs = frameTimesMs.reduce((sum, value) => sum + value, 0) / frameTimesMs.length;
  return {
    fps: averageFrameTimeMs > 0 ? 1000 / averageFrameTimeMs : 0,
    averageFrameTimeMs,
    p95FrameTimeMs: sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)],
    maxFrameTimeMs: sorted[sorted.length - 1],
    sampleCount: frameTimesMs.length,
  };
}

export function recordDesktopFrame(phase: string, frameTimesMs: readonly number[], log = true): FrameWindowStats {
  const stats = summarizeFrameWindow(frameTimesMs);
  latestFrames.set(phase, stats);
  if (isDevelopment && log) {
    console.info(`[perf][${phase}]`, {
      fps: Math.round(stats.fps * 10) / 10,
      averageFrameTimeMs: Math.round(stats.averageFrameTimeMs * 100) / 100,
      p95FrameTimeMs: Math.round(stats.p95FrameTimeMs * 100) / 100,
      maxFrameTimeMs: Math.round(stats.maxFrameTimeMs * 100) / 100,
      samples: stats.sampleCount,
    });
  }
  return stats;
}

export function setDesktopPerformanceTier(tier: PerformanceTier, reason: string): void {
  if (performanceTier === tier) return;
  performanceTier = tier;
  if (typeof document !== "undefined") document.documentElement.dataset.performanceTier = tier;
  markDesktopPerformance("theme", "performance-tier", { tier, reason });
}

export function getDesktopPerformanceTier(): PerformanceTier {
  return performanceTier;
}

export function recordWebGlRenderer(renderer: WebGLRenderingContext | WebGL2RenderingContext, canvas: HTMLCanvasElement): boolean {
  const debugInfo = renderer.getExtension("WEBGL_debug_renderer_info") as {
    UNMASKED_VENDOR_WEBGL: number;
    UNMASKED_RENDERER_WEBGL: number;
  } | null;
  const vendor = debugInfo
    ? String(renderer.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL))
    : String(renderer.getParameter(renderer.VENDOR));
  const name = debugInfo
    ? String(renderer.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL))
    : String(renderer.getParameter(renderer.RENDERER));
  rendererInfo = {
    webGlVendor: vendor,
    webGlRenderer: name,
    canvasResolution: `${canvas.width}×${canvas.height}`,
  };
  const softwareRenderer = /swiftshader|basic render|software raster|llvmpipe|warp/i.test(`${vendor} ${name}`);
  if (isDevelopment) {
    markDesktopPerformance("gwen", "webgl-environment", {
      vendor,
      renderer: name,
      canvasResolution: rendererInfo.canvasResolution,
      devicePixelRatio: window.devicePixelRatio || 1,
      gpuAcceleration: softwareRenderer ? "unavailable" : "available",
    });
  }
  return softwareRenderer;
}

export function markWebGlContextLost(): void {
  contextLost = true;
  contextLostCount += 1;
  markDesktopPerformance("gwen", "webgl-context-lost");
}

export function updateWebGlCanvasResolution(canvas: HTMLCanvasElement): void {
  rendererInfo = { ...rendererInfo, canvasResolution: `${canvas.width}×${canvas.height}` };
}

export function startDesktopPerformanceMonitor(): void {
  if (!isDevelopment || monitorStarted || typeof window === "undefined") return;
  monitorStarted = true;
  document.documentElement.dataset.performanceTier = performanceTier;
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  markDesktopPerformance("startup", "react-entry", {
    navigationType: navigation?.type,
    domInteractiveMs: navigation?.domInteractive ? Math.round(navigation.domInteractive) : undefined,
  });

  if ("PerformanceObserver" in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration <= 50) continue;
          longTaskCount += 1;
          const phase = document.querySelector(".lr-auth-page") ? "auth" : "runtime";
          if (entry.duration > 100) {
            console.warn("[LONG_TASK]", {
              name: entry.name,
              durationMs: Math.round(entry.duration * 100) / 100,
              phase,
            });
          }
        }
      });
      observer.observe({ type: "longtask", buffered: true });
    } catch {
      // 旧版 WebView2 运行时中 Long Task API 为可选能力。
    }
  }

  const runtime = navigator.userAgent.match(/(?:Edg|Edge)\/([\d.]+)/)?.[1] ?? "unavailable";
  console.info("[perf][startup] environment", {
    webView2Runtime: runtime,
    hardwareConcurrency: navigator.hardwareConcurrency || 0,
    devicePixelRatio: window.devicePixelRatio || 1,
    screenResolution: `${window.screen.width}×${window.screen.height}`,
    visibilityState: document.visibilityState,
  });
}

export function getDesktopPerformanceSnapshot(): DesktopPerformanceSnapshot {
  const runtime = typeof navigator === "undefined"
    ? undefined
    : navigator.userAgent.match(/(?:Edg|Edge)\/([\d.]+)/)?.[1];
  return {
    tier: performanceTier,
    visibilityState: typeof document === "undefined" ? "unavailable" : document.visibilityState,
    webView2Runtime: runtime ?? "unavailable",
    hardwareConcurrency: typeof navigator === "undefined" ? 0 : navigator.hardwareConcurrency || 0,
    devicePixelRatio: typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
    screenResolution: typeof window === "undefined" || !window.screen
      ? "unavailable"
      : `${window.screen.width ?? 0}×${window.screen.height ?? 0}`,
    contextLost,
    contextLostCount,
    longTaskCount,
    activity: { ...activityCounts },
    ...rendererInfo,
  };
}

export function getDesktopFrameStats(): ReadonlyMap<string, FrameWindowStats> {
  return new Map(latestFrames);
}
