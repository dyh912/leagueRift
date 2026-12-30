import { registerDesktopActivity, type PerformanceTier } from "../performance/DesktopPerformanceMonitor";

export interface ThemeAnimationState {
  visible: boolean;
  documentVisible: boolean;
  focused: boolean;
  pointerMoving: boolean;
  reducedMotion: boolean;
  performanceTier: PerformanceTier;
}

const defaultState: ThemeAnimationState = {
  visible: false,
  documentVisible: true,
  focused: true,
  pointerMoving: false,
  reducedMotion: false,
  performanceTier: "balanced",
};

export function selectThemeFrameIntervalMs(state: ThemeAnimationState): number | undefined {
  if (!state.visible || !state.documentVisible || state.reducedMotion) return undefined;
  // 可见的 WebView2 窗口可能没有 DOM 焦点，不能据此视作隐藏。
  if (state.performanceTier === "low") return 50;
  if (state.pointerMoving) return state.performanceTier === "high" ? 1000 / 60 : 1000 / 45;
  return 1000 / 30;
}

export class ThemeAnimationController {
  private state = { ...defaultState };
  private animationFrame: number | undefined;
  private releaseAnimationFrame: (() => void) | undefined;
  private lastFrameAt: number | undefined;
  private nextFrameAt: number | undefined;
  private needsRender = false;
  private disposed = false;

  constructor(
    private readonly drawFrame: (now: number, elapsedMs: number) => void,
    private readonly requestFrame: (callback: FrameRequestCallback) => number = (callback) => window.requestAnimationFrame(callback),
    private readonly cancelFrame: (handle: number) => void = (handle) => window.cancelAnimationFrame(handle),
  ) {}

  setState(patch: Partial<ThemeAnimationState>): void {
    if (this.disposed) return;
    let changed = false;
    for (const [key, value] of Object.entries(patch) as [keyof ThemeAnimationState, ThemeAnimationState[keyof ThemeAnimationState]][]) {
      if (this.state[key] === value) continue;
      Object.assign(this.state, { [key]: value });
      changed = true;
    }
    if (!changed) return;
    this.needsRender = true;
    this.reconcile();
  }

  invalidate(): void {
    if (this.disposed) return;
    this.needsRender = true;
    this.reconcile();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelScheduledFrame();
    this.lastFrameAt = undefined;
    this.nextFrameAt = undefined;
  }

  private reconcile(): void {
    const visible = this.state.visible && this.state.documentVisible;
    if (!visible || (!this.needsRender && selectThemeFrameIntervalMs(this.state) === undefined)) {
      this.cancelScheduledFrame();
      this.lastFrameAt = undefined;
      this.nextFrameAt = undefined;
      return;
    }
    if (this.animationFrame !== undefined) return;
    this.releaseAnimationFrame = registerDesktopActivity("activeAnimationFrames");
    this.animationFrame = this.requestFrame(this.onAnimationFrame);
  }

  private onAnimationFrame = (now: number): void => {
    this.animationFrame = undefined;
    this.releaseAnimationFrame?.();
    this.releaseAnimationFrame = undefined;
    if (this.disposed || !this.state.visible || !this.state.documentVisible) return;

    const interval = selectThemeFrameIntervalMs(this.state);
    const forced = this.needsRender || this.nextFrameAt === undefined;
    if (forced || (interval !== undefined && now + 1.5 >= this.nextFrameAt!)) {
      const elapsedMs = this.lastFrameAt === undefined ? interval ?? 0 : now - this.lastFrameAt;
      this.needsRender = false;
      this.lastFrameAt = now;
      this.nextFrameAt = interval === undefined
        ? undefined
        : forced || now > this.nextFrameAt! + interval
          ? now + interval
          : this.nextFrameAt! + interval;
      this.drawFrame(now, elapsedMs);
    }
    this.reconcile();
  };

  private cancelScheduledFrame(): void {
    if (this.animationFrame === undefined) return;
    this.cancelFrame(this.animationFrame);
    this.animationFrame = undefined;
    this.releaseAnimationFrame?.();
    this.releaseAnimationFrame = undefined;
  }
}
