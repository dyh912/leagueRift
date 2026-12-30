import { useId, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./GameDataDisplay.css";

export function GameDataRichTooltip({ children, content, label, onOpen, className, tooltipClassName }: { children: ReactNode; content: ReactNode; label: string; onOpen?: () => void; className?: string; tooltipClassName?: string }) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const show = () => { setOpen(true); onOpen?.(); };
  const hide = (event: MouseEvent<HTMLElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && (anchor.current?.contains(next) || panel.current?.contains(next))) return;
    setOpen(false);
  };
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const bounds = anchor.current?.getBoundingClientRect();
      if (!bounds) return;
      const width = panel.current?.offsetWidth ?? 420;
      const height = panel.current?.offsetHeight ?? 240;
      const below = bounds.bottom;
      setPosition({ left: Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12)),
        top: Math.max(12, Math.min(below + height <= window.innerHeight - 12 ? below : bounds.top - height, window.innerHeight - height - 12)) });
    };
    update();
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : undefined;
    if (panel.current) resize?.observe(panel.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { resize?.disconnect(); window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open]);
  return <span ref={anchor} className={["gd-rich-trigger game-data-hover", className].filter(Boolean).join(" ")} tabIndex={0} aria-label={label}
    aria-describedby={open ? id : undefined} onMouseEnter={show} onMouseLeave={hide} onFocus={show}
    onBlur={(event) => { if (!panel.current?.contains(event.relatedTarget as Node | null)) setOpen(false); }}
    onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
    {children}
    {open && createPortal(<aside ref={panel} id={id} className={["gd-rich-tooltip", tooltipClassName].filter(Boolean).join(" ")} role="tooltip" style={position}
      onMouseLeave={hide} onBlur={(event) => { if (!anchor.current?.contains(event.relatedTarget as Node | null)) setOpen(false); }} tabIndex={0}>{content}</aside>, document.body)}
  </span>;
}
