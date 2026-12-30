import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function usePlayerTagPortal(width: number) {
  const anchor = useRef<HTMLSpanElement>(null);
  const portal = useRef<HTMLElement>(null);
  const showTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const clear = () => { window.clearTimeout(showTimer.current); window.clearTimeout(hideTimer.current); };
  const keep = () => window.clearTimeout(hideTimer.current);
  const show = () => {
    clear();
    showTimer.current = window.setTimeout(() => setOpen(true), 50);
  };
  const hide = () => {
    clear();
    hideTimer.current = window.setTimeout(() => setOpen(false), 120);
  };
  const close = () => { clear(); setOpen(false); };
  useEffect(() => clear, []);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const bounds = anchor.current?.getBoundingClientRect();
      if (!bounds) return;
      const box = portal.current?.getBoundingClientRect();
      const actualWidth = Math.min(box?.width || width, window.innerWidth - 24);
      const height = box?.height || 60;
      setPosition({ left: Math.max(12, Math.min(window.innerWidth - actualWidth - 12, bounds.left)),
        top: Math.max(12, Math.min(window.innerHeight - height - 12,
          bounds.bottom + height + 8 > window.innerHeight ? bounds.top - height - 8 : bounds.bottom + 6)) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : undefined;
    if (portal.current) observer?.observe(portal.current);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); observer?.disconnect(); };
  }, [open, width]);
  return { anchor, portal, open, position, show, hide, keep, close };
}
