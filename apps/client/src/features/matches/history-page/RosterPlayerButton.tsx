import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { championName, positionName } from "../../../game-data";
import { ChampionAssetImage, ProfileAssetImage } from "../../game-data/LolAssetImage";
import { collectEncounters } from "../history-support/filtersAndSelectors";
import "./RosterPlayerButton.css";

type Props = {
  player: MatchRosterPlayer;
  current: boolean;
  side: "allyRoster" | "enemyRoster";
  history?: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
};

export function RosterPlayerButton({ player, current, side, history, championNames, onOpenPlayer }: Props) {
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [anchor, setAnchor] = useState<DOMRect>();
  const panel = useRef<HTMLElement>(null);
  const name = `${player.gameName}${player.tagLine ? " #" + player.tagLine : ""}`;
  const enabled = Boolean(player.puuid && onOpenPlayer);
  function hide() {
    clearTimeout(timer.current);
    setAnchor(undefined);
  }
  function leave() {
    clearTimeout(timer.current);
    if (anchor) timer.current = setTimeout(hide, 130);
  }
  function show(button: HTMLButtonElement) {
    if (!history || !enabled) return;
    clearTimeout(timer.current);
    if (anchor) return;
    timer.current = setTimeout(() => {
      if (button.matches(":hover") || document.activeElement === button) setAnchor(button.getBoundingClientRect());
    }, 180);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    const card = panel.current;
    if (!anchor || !card) return;
    const left = anchor.left - card.offsetWidth - 10;
    card.style.left = Math.max(8, left >= 8 ? left : Math.min(anchor.right + 10, window.innerWidth - card.offsetWidth - 8)) + "px";
    card.style.top = Math.max(8, Math.min(anchor.top + anchor.height / 2 - card.offsetHeight / 2, window.innerHeight - card.offsetHeight - 8)) + "px";
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") hide(); };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", escape);
    };
  }, [anchor]);
  const record = anchor && history && !current
    ? collectEncounters(history, side).find(row => row.puuid.toLowerCase() === player.puuid.toLowerCase())
    : undefined;
  const label = player.puuid ? `查看 ${name} 的战绩` : name;
  return <>
    <button type="button" className={`match-roster-player ${current ? "current-player" : ""} ${history ? "history-roster-trigger" : ""}`}
      title={history ? undefined : label} aria-label={label} aria-describedby={anchor ? id : undefined}
      disabled={!enabled} onMouseEnter={event => show(event.currentTarget)} onMouseLeave={leave}
      onFocus={event => show(event.currentTarget)} onBlur={event => { if (!panel.current?.contains(event.relatedTarget)) hide(); }}
      onClick={event => { event.stopPropagation(); hide(); onOpenPlayer?.(player); }}>
      <ChampionAssetImage id={player.championId} alt=""/><b>{player.gameName}</b>
    </button>
    {anchor && createPortal(<aside role="dialog" aria-label={name} id={id} ref={panel} className="history-roster-preview"
      onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={leave} onBlur={hide}
      onClick={event => event.stopPropagation()}>
      <ProfileAssetImage id={player.profileIconId} alt=""/>
      <div>
        <strong>{player.gameName} {player.tagLine && <small>#{player.tagLine}</small>}</strong>
        <span>{championName(player.championId, championNames)}{player.teamPosition && ` · ${positionName(player.teamPosition)}`}</span>
      </div>
      <footer>
        <span>{current ? "当前查看的玩家" : side === "allyRoster" ? "队友" : "对手"}
          {record && ` · ${record.wins} 胜 ${record.games - record.wins} 负`}</span>
        <button type="button" onClick={() => { hide(); onOpenPlayer?.(player); }}>查看战绩 ›</button>
      </footer>
    </aside>, document.body)}
  </>;
}
