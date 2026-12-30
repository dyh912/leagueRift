import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { EncounterSummary } from "@leaguerift/game-bridge";
import { buildEncounterGameViewModel, loadEncounterGameViews, type EncounterGameViewModel } from "../encounters/encounterHistory";
import { EncounterTagPopover } from "./EncounterTagPopover";
import "./EncounterTagHover.css";

export function EncounterTagHover({ summary, children, onOpenMatch }: {
  summary: EncounterSummary;
  children: ReactNode;
  onOpenMatch?: (gameId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [views, setViews] = useState<EncounterGameViewModel[]>([]);
  const [position, setPosition] = useState({ left: 12, top: 12, maxWidth: window.innerWidth - 24, maxHeight: 240 });
  const trigger = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLElement>(null);
  const showTimer = useRef<number | undefined>(undefined);
  const hideTimer = useRef<number | undefined>(undefined);
  const panelId = useId();
  const clearTimers = () => { window.clearTimeout(showTimer.current); window.clearTimeout(hideTimer.current); };
  const show = () => { clearTimers(); showTimer.current = window.setTimeout(() => setOpen(true), 50); };
  const retain = () => { clearTimers(); };
  const hide = () => { clearTimers(); hideTimer.current = window.setTimeout(() => setOpen(false), 120); };
  const close = () => { clearTimers(); setOpen(false); };

  useEffect(() => () => { window.clearTimeout(showTimer.current); window.clearTimeout(hideTimer.current); }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const records = summary.recentGames.slice(0, 5);
    setViews(records.map(record => ({ ...buildEncounterGameViewModel(record, undefined), loading: true })));
    void loadEncounterGameViews(records, view => {
      if (!cancelled) setViews(current => current.map(item => item.record.id === view.record.id && item.record.gameId === view.record.gameId ? view : item));
    }).catch(() => {
      if (!cancelled) setViews(records.map(record => buildEncounterGameViewModel(record, undefined)));
    });
    return () => { cancelled = true; };
  }, [open, summary]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (!trigger.current || !panel.current) return;
      const anchor = trigger.current.getBoundingClientRect();
      const popup = panel.current.getBoundingClientRect();
      const cssWidth = parseFloat(window.getComputedStyle(panel.current).width);
      const scale = cssWidth > 0 && popup.width > 0 ? popup.width / cssWidth : 1;
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
      const left = Math.max(12, Math.min(anchor.left, viewportWidth - popup.width - 12));
      const preferredTop = anchor.bottom + popup.height + 6 <= viewportHeight - 12 ? anchor.bottom + 6 : anchor.top - popup.height - 6;
      const next = { left: left / scale, top: Math.max(12, Math.min(preferredTop, viewportHeight - popup.height - 12)) / scale,
        maxWidth: Math.max(1, viewportWidth - 24) / scale, maxHeight: Math.min(240, Math.max(1, viewportHeight - 24) / scale) };
      setPosition(current => Object.keys(next).every(key => current[key as keyof typeof next] === next[key as keyof typeof next]) ? current : next);
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(panel.current!);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { observer?.disconnect(); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  const leavesPopover = (next: EventTarget | null) => !(next instanceof Node && (trigger.current?.contains(next) || panel.current?.contains(next)));
  return <span ref={trigger} className="player-card-tag-hover" tabIndex={0} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
    onMouseEnter={show} onMouseLeave={hide} onFocus={show}
    onBlur={event => { if (leavesPopover(event.relatedTarget)) close(); }}
    onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
    {children}
    {open && createPortal(<aside ref={panel} id={panelId} className="encounter-tag-popover encounter-popover" role="dialog" aria-label="共同历史对局" style={position}
      onMouseEnter={retain} onMouseLeave={hide} onFocus={retain}
      onBlur={event => { if (leavesPopover(event.relatedTarget)) close(); }}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); trigger.current?.focus(); close(); } }}>
      <EncounterTagPopover summary={summary} views={views} onOpenMatch={onOpenMatch ? gameId => { close(); onOpenMatch(gameId); } : undefined}/>
    </aside>, document.body)}
  </span>;
}
