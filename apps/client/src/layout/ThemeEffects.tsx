import { useEffect, useRef } from "react";
import type { ThemeId } from "../theme";
import { ThemeAnimationController } from "./ThemeAnimationController";
import { observeNativeWindowMinimized } from "../performance/desktopWindowVisibility";
import "./ThemeEffects.css";
import {
  getDesktopPerformanceTier,
  recordDesktopFrame,
  registerDesktopActivity,
  scheduleTrackedTimeout,
  type PerformanceTier,
} from "../performance/DesktopPerformanceMonitor";

type Particle = {
  x: number;
  y: number;
  radius: number;
  velocityX: number;
  velocityY: number;
  alpha: number;
  color: string;
  twinklePhase: number;
  twinkleSpeed: number;
};

const particleThemes: Record<ThemeId, {
  colors: string[];
  countRatio: number;
  countMin: number;
  countMax: number;
  radius: [number, number];
  alpha: [number, number];
  velocityX: [number, number];
  velocityY: [number, number];
}> = {
  "aurora-rift": {
    colors: ["255,255,255", "94,234,255", "61,214,163", "214,166,79"],
    countRatio: 22,
    countMin: 44,
    countMax: 82,
    radius: [0.72, 2.15],
    alpha: [0.14, 0.52],
    velocityX: [-0.06, 0.06],
    velocityY: [0.06, 0.22],
  },
  "dream-meteor": {
    colors: ["255,255,255", "181,124,255", "255,111,177", "125,211,252"],
    countRatio: 20,
    countMin: 50,
    countMax: 92,
    radius: [0.76, 2.55],
    alpha: [0.12, 0.6],
    velocityX: [-0.08, 0.12],
    velocityY: [0.08, 0.26],
  },
};

function randomBetween([min, max]: [number, number]) {
  return min + Math.random() * (max - min);
}

export function ThemeEffects({ enabled, page, theme }: { enabled: boolean; page: string; theme: ThemeId }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let resizeFrame: number | undefined;
    let cancelPointerIdleTimer: (() => void) | undefined;
    let pointerMoving = false;
    let lastPointerMovedAt = 0;
    let visible = false;
    let focused = document.hasFocus();
    let nativeMinimized = false;
    let latestPointer: { x: number; y: number } | undefined;
    const pointer = { x: -10_000, y: -10_000 };
    const tier: PerformanceTier = getDesktopPerformanceTier();
    const lowTier = tier === "low";
    const root = rootRef.current;
    const glow = glowRef.current;
    if (glow) glow.hidden = lowTier;
    const releaseSubscriptions = registerDesktopActivity("activeSubscriptions");
    const particleStyle = particleThemes[theme];
    const standardParticleCount = Math.max(
      Math.round(particleStyle.countMin * 0.65),
      Math.min(Math.round(particleStyle.countMax * 0.65), Math.round(width / particleStyle.countRatio)),
    );
    const particleCount = lowTier ? 20 : standardParticleCount;
    const reportedFrameTimes: number[] = [];
    let reportWindowStartedAt = performance.now();
    let animationController: ThemeAnimationController | undefined;
    const initialFrameMs = 1000 / 30;
    const particles: Particle[] = Array.from({ length: particleCount }, (_, index) => ({
      x: Math.random(),
      y: Math.random(),
      radius: randomBetween(particleStyle.radius),
      velocityX: randomBetween(particleStyle.velocityX),
      velocityY: randomBetween(particleStyle.velocityY),
      alpha: randomBetween(particleStyle.alpha),
      color: particleStyle.colors[index % particleStyle.colors.length],
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.016 + Math.random() * 0.026,
    }));

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const scheduleResize = () => {
      if (resizeFrame !== undefined) return;
      resizeFrame = window.requestAnimationFrame(() => {
        resizeFrame = undefined;
        resize();
        animationController?.invalidate();
      });
    };
    const drawFrame = (now: number, elapsedMs: number) => {
      if (latestPointer) {
        pointer.x = latestPointer.x;
        pointer.y = latestPointer.y;
        latestPointer = undefined;
      }
      const frameScale = Math.min((elapsedMs || initialFrameMs) / initialFrameMs, 2);
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = "lighter";
      const pointerIsActive = pointerMoving && now - lastPointerMovedAt < 1_000;
      const influenceRadiusSquared = 190 * 190;
      for (const particle of particles) {
        const x = particle.x * width;
        const y = particle.y * height;
        let influence = 0;
        if (pointerIsActive) {
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const distanceSquared = dx * dx + dy * dy;
          if (distanceSquared < influenceRadiusSquared) {
            influence = 1 - Math.sqrt(distanceSquared) / 190;
          }
        }
        particle.x += (particle.velocityX / width + influence * 0.00045) * frameScale;
        particle.y += (particle.velocityY / height - influence * 0.00018) * frameScale;
        particle.twinklePhase += particle.twinkleSpeed * frameScale;
        if (particle.x > 1.04) particle.x = -0.04;
        if (particle.x < -0.04) particle.x = 1.04;
        if (particle.y < -0.06) particle.y = 1.06;
        if (particle.y > 1.06) particle.y = -0.06;

        const alpha = particle.alpha * (0.72 + Math.sin(particle.twinklePhase) * 0.28);
        context.fillStyle = `rgba(${particle.color},${alpha})`;
        context.beginPath();
        context.arc(x, y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
      if (glow && !lowTier && pointerMoving) {
        const targetX = pointer.x - 170;
        const targetY = pointer.y - 170;
        const easing = 1 - Math.pow(1 - 0.12, frameScale);
        const currentX = Number(glow.dataset.x ?? -400) + (targetX - Number(glow.dataset.x ?? -400)) * easing;
        const currentY = Number(glow.dataset.y ?? -400) + (targetY - Number(glow.dataset.y ?? -400)) * easing;
        glow.dataset.x = String(currentX);
        glow.dataset.y = String(currentY);
        glow.style.transform = `translate3d(${currentX}px,${currentY}px,0)`;
      }
      if (elapsedMs > 0) reportedFrameTimes.push(elapsedMs);
      if (now - reportWindowStartedAt >= 5_000 && reportedFrameTimes.length) {
        recordDesktopFrame("theme", reportedFrameTimes);
        reportedFrameTimes.length = 0;
        reportWindowStartedAt = now;
      }
    };

    resize();
    const onPointerMove = (event: PointerEvent) => {
      latestPointer = { x: event.clientX, y: event.clientY };
      lastPointerMovedAt = performance.now();
      pointerMoving = true;
      animationController?.setState({ pointerMoving: true });
      cancelPointerIdleTimer?.();
      cancelPointerIdleTimer = scheduleTrackedTimeout(() => {
        cancelPointerIdleTimer = undefined;
        pointerMoving = false;
        animationController?.setState({ pointerMoving: false });
      }, 1_000);
    };
    const onVisibilityChange = () => {
      animationController?.setState({ documentVisible: document.visibilityState === "visible" && !nativeMinimized });
    };
    const stopNativeVisibility = observeNativeWindowMinimized((minimized) => {
      nativeMinimized = minimized;
      onVisibilityChange();
    });
    const onBlur = () => animationController?.setState({ focused: false });
    const onFocus = () => animationController?.setState({ focused: true });
    const observer = root ? new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      animationController?.setState({ visible });
    }) : undefined;
    if (root && observer) observer.observe(root);
    animationController = new ThemeAnimationController(drawFrame);
    animationController.setState({
      visible,
      documentVisible: document.visibilityState === "visible" && !nativeMinimized,
      focused,
      reducedMotion,
      performanceTier: tier,
    });
    if (!reducedMotion) {
      window.addEventListener("resize", scheduleResize);
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener("blur", onBlur);
      window.addEventListener("focus", onFocus);
    }
    return () => {
      animationController?.dispose();
      observer?.disconnect();
      if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame);
      cancelPointerIdleTimer?.();
      window.removeEventListener("resize", scheduleResize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopNativeVisibility();
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      releaseSubscriptions();
    };
  }, [enabled, theme]);

  useEffect(() => {
    if (!enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const elements = Array.from(document.querySelectorAll<HTMLElement>(
      ".main-content .page.active > *, .main-content .feature-intro",
    ));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("theme-reveal-visible");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -55px", threshold: 0.04 });
    for (const element of elements) {
      element.classList.add("theme-reveal");
      observer.observe(element);
    }
    return () => observer.disconnect();
  }, [enabled, page]);

  return <div ref={rootRef} className={`theme-effects theme-effects-${theme} ${enabled ? "active" : "paused"}`} aria-hidden="true">
    <div className="theme-aurora theme-aurora-one"/>
    <div className="theme-aurora theme-aurora-two"/>
    <div className="theme-stream"/>
    <div className="theme-stars"/>
    <div className="theme-meteors">
      {Array.from({ length: 5 }, (_, index) => <i key={index}/>)}
    </div>
    <canvas ref={canvasRef} className="theme-particles"/>
    <div ref={glowRef} className="theme-pointer-glow"/>
    <div className="theme-noise"/>
  </div>;
}
