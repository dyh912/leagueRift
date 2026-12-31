import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import type { PlayerHeaderCompactVM, RankDisplayVM } from "./playerHeaderCompactVm";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import "./PlayerHistoryActions.css";

function fallbackImage(event: SyntheticEvent<HTMLImageElement>, fallbackUrl: string) {
  const image = event.currentTarget;
  if (image.src.endsWith(fallbackUrl) || image.dataset.fallbackApplied === "true") {
    image.style.visibility = "hidden";
    return;
  }
  image.dataset.fallbackApplied = "true";
  image.src = fallbackUrl;
}

function rankQueueLabel(rank: RankDisplayVM | null, fallback: "solo" | "flex"): string {
  if (rank?.queueType === "RANKED_SOLO_5x5" || fallback === "solo") return "单双排";
  return "灵活排位";
}

function hasDisplayableRiotName(vm: PlayerHeaderCompactVM): boolean {
  const name = vm.gameName.trim();
  if (!name || name === "未知玩家" || name.startsWith("unknown-")) return false;
  return name !== vm.puuid.slice(0, 8);
}

function RankMini({
  rank,
  fallback,
  status,
}: {
  rank: RankDisplayVM | null;
  fallback: "solo" | "flex";
  status?: PlayerHeaderCompactVM["profileStatus"];
}) {
  const queueLabel = rankQueueLabel(rank, fallback);
  const emptyText = status === "success" ? "无" : status === "error" ? "—" : "…";
  return <div
    className={`player-header-rank-mini rank-${fallback} ${rank ? "" : "is-empty"}`}
    title={rank ? `${queueLabel}: ${rank.text}` : `${queueLabel}: ${status === "error" ? "段位加载失败" : status === "success" ? "无排位记录" : "段位加载中"}`}
  >
    {rank
      ? <img
        className="player-header-rank-icon"
        src={rank.iconUrl}
        alt=""
        onError={(event) => fallbackImage(event, rank.fallbackIconUrl)}
      />
      : <span className="player-header-rank-icon is-placeholder" aria-hidden="true"/>}
    <span className="player-header-rank-text">{rank?.shortText ?? emptyText}</span>
  </div>;
}

export function PlayerHeaderCompact({
  vm,
  onSelect,
  onOpenProfile,
  onOpenChampionHistory,
  onOpenPositionHistory,
  positionLabel,
  hasSavedTag,
  onEditTag,
}: {
  vm: PlayerHeaderCompactVM;
  onSelect: () => void;
  onOpenProfile?: () => void;
  onOpenChampionHistory?: () => void;
  onOpenPositionHistory?: () => void;
  positionLabel?: string;
  hasSavedTag?: boolean;
  onEditTag?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLSpanElement>(null);
  const winRateText = vm.currentQueueStats?.winRateText ?? "-";
  const sampleText = vm.currentQueueStats?.total ? `(${vm.currentQueueStats.total})` : "";
  const kdaText = vm.kda?.text ?? "-";
  const showRiotName = hasDisplayableRiotName(vm);
  const headerName = showRiotName ? vm.gameName : vm.championName;
  const title = showRiotName ? `${vm.displayName} · ${vm.championName}` : `${vm.championName} · 当前对局玩家`;
  const hasMenuActions = Boolean(onOpenPositionHistory || onEditTag || onOpenChampionHistory);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return <div
    className="player-header-compact akari-player-header"
    onClick={onSelect}
    title={title}
    role="button"
    tabIndex={0}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect();
      }
    }}
  >
    <button
      type="button"
      className="player-header-profile-button"
      onClick={(event) => {
        event.stopPropagation();
        (onOpenChampionHistory ?? onOpenProfile)?.();
      }}
      title={onOpenChampionHistory ? `查看 ${vm.championName} 战绩` : title}
      aria-label={onOpenChampionHistory ? `查看 ${vm.championName} 战绩` : title}
    >
      <span className="player-header-avatar-wrap">
        <ChampionAssetImage
          id={vm.championId}
          className="player-header-avatar"
          metadataIcon={vm.championIconUrl}
          alt={vm.championName}
        />
        {typeof vm.level === "number" && <span className="player-header-level">{vm.level}</span>}
      </span>
    </button>

    <span className="player-header-main">
      <span className="player-header-name-row">
        <button type="button" className="player-header-name player-history-name-link" title={`查看 ${vm.displayName} 的完整战绩`} onClick={(event) => { event.stopPropagation(); onOpenProfile?.(); }}>{headerName}</button>
        {showRiotName && vm.tagLine && <span className="player-header-tag">#{vm.tagLine}</span>}
        {hasMenuActions && <span className="player-history-menu-wrap" ref={menuRef} onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className={`player-history-menu-trigger ${hasSavedTag ? "has-saved-tag" : ""}`}
            title="更多操作（分路战绩 / 玩家标记）"
            aria-label="更多操作"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
          >⋮</button>
          {menuOpen && <div className="player-history-menu-popover" role="menu">
            {onOpenChampionHistory && <button
              type="button"
              role="menuitem"
              className="player-history-menu-item"
              onClick={() => { setMenuOpen(false); onOpenChampionHistory(); }}
            >查看 {vm.championName} 战绩</button>}
            {onOpenPositionHistory && <button
              type="button"
              role="menuitem"
              className="player-history-menu-item player-history-position-link"
              onClick={() => { setMenuOpen(false); onOpenPositionHistory(); }}
            >查看{positionLabel ?? "该位置"}战绩</button>}
            {onEditTag && <button
              type="button"
              role="menuitem"
              className={`player-history-menu-item player-history-tag-link ${hasSavedTag ? "is-tagged" : ""}`}
              onClick={() => { setMenuOpen(false); onEditTag(); }}
            >{hasSavedTag ? "编辑玩家标记" : "标记该玩家"}</button>}
          </div>}
        </span>}
      </span>

      <span className="player-header-rank-row">
        <RankMini rank={vm.soloRank} fallback="solo" status={vm.profileStatus}/>
        <RankMini rank={vm.flexRank} fallback="flex" status={vm.profileStatus}/>
      </span>

      <span className="player-header-stat-row">
        <span className="player-header-winrate">
          <strong>{winRateText}</strong>
          {sampleText && <small>{sampleText}</small>}
        </span>
        <strong className="player-header-kda">{kdaText}</strong>
        <span className="player-header-lanes" aria-label="近期分路">
          {Array.from({ length: 4 }).map((_, index) => {
            const lane = vm.recentLaneIcons[index];
            return lane
              ? <img
                src={lane.iconUrl}
                alt={lane.title}
                title={lane.title}
                onError={(event) => fallbackImage(event, lane.fallbackIconUrl)}
                key={`${lane.position}-${index}`}
              />
              : <i title="暂无分路样本" key={`empty-lane-${index}`}/>;
          })}
        </span>
      </span>
    </span>
  </div>;
}
