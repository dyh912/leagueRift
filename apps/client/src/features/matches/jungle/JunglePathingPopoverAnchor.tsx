import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import type { JunglePreferenceTabKey } from "../JunglePreferenceViewModel";

export type JungleTooltipPosition = { left: number; top: number };

/** 悬停状态控制显隐；数据就绪态与当前选中标签由调用方管理。 */
export function JunglePathingPopoverAnchor({ presentation, onOpen, onTabChange, render, children }: {
  presentation: "default" | "ongoing-akari";
  onOpen?: () => void;
  onTabChange?: (key: JunglePreferenceTabKey) => void;
  render: (args: { onTabChange?: (key: JunglePreferenceTabKey) => void }) => ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [position, setPosition] = useState<JungleTooltipPosition>({ left: 12, top: 12 });
  const closeTimer = useRef<number | undefined>(undefined);
  const measureRaf = useRef<number | undefined>(undefined);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLElement>(null);
  const openRef = useRef(false);
  const pinnedRef = useRef(false);
  const sizeRef = useRef({ width: 0, height: 0 });
  const callbacks = useRef({ onOpen });
  callbacks.current = { onOpen };
  const cancelClose = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = undefined;
  }, []);
  const close = useCallback(() => {
    cancelClose();
    pinnedRef.current = false;
    openRef.current = false;
    setOpen(false);
  }, [cancelClose]);
  const scheduleClose = () => {
    if (pinnedRef.current) return;
    cancelClose();
    closeTimer.current = window.setTimeout(close, 220);
  };
  const measurePanel = useCallback(() => {
    if (!openRef.current || !triggerRef.current) return;
    const bounds = triggerRef.current.getBoundingClientRect();
    const panel = tooltipRef.current?.getBoundingClientRect();
    if (panel && panel.width > 0 && panel.height > 0
      && (Math.abs(sizeRef.current.width - panel.width) >= 1 || Math.abs(sizeRef.current.height - panel.height) >= 1)) {
      sizeRef.current = { width: panel.width, height: panel.height };
    }
    const width = Math.min(sizeRef.current.width || 690, window.innerWidth - 24);
    const height = Math.min(sizeRef.current.height || 560, window.innerHeight - 24);
    const clamp = (value: number, max: number) => Math.min(Math.max(value, 12), Math.max(12, max));
    const next = {
      left: clamp(bounds.left + bounds.width / 2 - width / 2, window.innerWidth - width - 12),
      top: clamp(bounds.bottom + 8 + height <= window.innerHeight - 12 ? bounds.bottom + 8 : bounds.top - height - 8, window.innerHeight - height - 12),
    };
    setPosition((prev) => Math.abs(prev.left - next.left) < 1 && Math.abs(prev.top - next.top) < 1 ? prev : next);
  }, []);
  const scheduleMeasure = useCallback(() => {
    if (measureRaf.current !== undefined) window.cancelAnimationFrame(measureRaf.current);
    measureRaf.current = window.requestAnimationFrame(() => { measureRaf.current = undefined; measurePanel(); });
  }, [measurePanel]);
  const show = () => {
    cancelClose();
    if (!openRef.current) {
      openRef.current = true;
      setMounted(true);
      setOpen(true);
      callbacks.current.onOpen?.();
    }
    measurePanel();
  };
  useLayoutEffect(() => { if (open) measurePanel(); }, [open, measurePanel]);
  useEffect(() => {
    if (!mounted || !tooltipRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(tooltipRef.current);
    return () => observer.disconnect();
  }, [mounted, scheduleMeasure]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !tooltipRef.current?.contains(target)) close();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("scroll", scheduleMeasure, true);
    };
  }, [open, close, scheduleMeasure]);
  useEffect(() => () => {
    cancelClose();
    if (measureRaf.current !== undefined) window.cancelAnimationFrame(measureRaf.current);
  }, [cancelClose]);
  return <span ref={triggerRef} className={`jungle-pathing-hover ${presentation === "ongoing-akari" ? "ongoing-akari" : ""}`}
    tabIndex={0} aria-label="查看打野偏好详情" aria-expanded={open}
    onPointerEnter={show} onPointerLeave={scheduleClose}
    onClick={(event) => { event.stopPropagation(); if (pinnedRef.current) close(); else { pinnedRef.current = true; show(); } }}
    onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pinnedRef.current = true; show(); } }}
  >{children}{mounted && createPortal(<aside ref={tooltipRef} role="tooltip" aria-hidden={!open}
    className={`game-data-tooltip jungle-pathing-detail-tooltip ${presentation === "ongoing-akari" ? "ongoing-akari" : ""}`}
    style={{ ...position, visibility: open ? "visible" : "hidden", opacity: open ? 1 : 0,
      ...(!open ? { pointerEvents: "none" as const } : {}) }}
    inert={!open} onPointerEnter={cancelClose} onPointerLeave={scheduleClose} onClick={(event) => event.stopPropagation()}
  >{render({ onTabChange })}</aside>, document.body)}</span>;
}
