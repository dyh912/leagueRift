import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChampionIcon } from "../../shared/assets/ChampionIcon";
import { hasChampionMasteryStar, masteryLastPlayedDate, sortedMasteryGrades, type PlayerChampionUsageVM } from "./playerChampionUsage";
import "./styles/PlayerChampionUsage.css";

function percentText(value?: number): string {
  return typeof value === "number" ? `${Math.round(value * 100)}%` : "--";
}

function ChampionUsageItem({
  champion,
  onSelectChampion,
}: {
  champion: PlayerChampionUsageVM;
  onSelectChampion?: (championId: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const anchor = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLElement>(null);
  const tooltipId = useId();
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const bounds = anchor.current?.getBoundingClientRect();
      const panel = tooltip.current;
      if (!bounds || !panel) return;
      const panelBounds = panel.getBoundingClientRect();
      const scale = panel.offsetWidth ? panelBounds.width / panel.offsetWidth || 1 : 1;
      const width = panelBounds.width, height = panelBounds.height;
      const left = Math.max(12, Math.min(window.innerWidth - width - 12, bounds.left + bounds.width / 2 - width / 2));
      const above = bounds.top - height - 8;
      const top = Math.max(12, Math.min(above >= 12 ? above : bounds.bottom + 8, window.innerHeight - height - 12));
      setPosition({ left: left / scale, top: top / scale });
    };
    update();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    if (tooltip.current) observer?.observe(tooltip.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => { observer?.disconnect(); window.removeEventListener("resize", update); window.removeEventListener("scroll", update, true); };
  }, [open]);
  const mastery = champion.mastery;
  const masteryPoints = mastery?.championPoints.toLocaleString("zh-CN");
  const grades = sortedMasteryGrades(mastery?.milestoneGrades);
  const lastPlayed = masteryLastPlayedDate(mastery?.lastPlayTime);
  const masteryLabel = mastery
    ? `${mastery.championLevel} 级，${masteryPoints} 成就点数`
    : undefined;
  const usageLabel = champion.count === undefined
    ? undefined
    : `近期 ${champion.count} 场，${champion.wins ?? 0} 胜 ${champion.losses ?? 0} 负，胜率 ${percentText(champion.winRate)}`;
  return <button
    ref={anchor}
    type="button"
    className="player-champion-usage-icon"
    aria-label={[champion.name, usageLabel, masteryLabel].filter(Boolean).join("，")}
    aria-describedby={open ? tooltipId : undefined}
    onMouseEnter={() => setOpen(true)}
    onMouseLeave={() => setOpen(false)}
    onFocus={() => setOpen(true)}
    onBlur={() => setOpen(false)}
    onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
    onClick={() => onSelectChampion?.(champion.id)}
  >
    <ChampionIcon
      championId={champion.id}
      size={20}
      ring
      ringWidth={1}
      ringColor={champion.ringColor ?? "rgba(255,255,255,.38)"}
      title={champion.name}
    />
    {hasChampionMasteryStar(mastery) && <svg
      className="player-champion-usage-mastery-star"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 2.75 14.85 8.53l6.38.93-4.62 4.5 1.09 6.35L12 17.31l-5.7 3 1.09-6.35-4.62-4.5 6.38-.93L12 2.75Z"/>
    </svg>}
    {open && createPortal(<aside ref={tooltip} id={tooltipId} className="game-data-tooltip player-champion-usage-popover" style={position} role="tooltip">
      <header>
        <ChampionIcon championId={champion.id} size={22} round ring ringWidth={1} ringColor={champion.ringColor}/>
        <strong>{champion.name}</strong>
      </header>
      {usageLabel && <section className="player-champion-usage-section"><h4>近期战绩</h4><span>{usageLabel}</span></section>}
      {mastery && <section className="player-champion-usage-section">
        <h4>英雄熟练度</h4>
        <dl className="player-champion-usage-details">
          <dt>熟练度等级</dt><dd>{mastery.championLevel} 级</dd>
          <dt>成就点数</dt><dd>{masteryPoints}</dd>
          {mastery.highestGrade && <><dt>最高成绩</dt><dd>{mastery.highestGrade}</dd></>}
          {typeof mastery.championSeasonMilestone === "number" && <><dt>赛季里程碑</dt><dd>{mastery.championSeasonMilestone}</dd></>}
          {lastPlayed && <><dt>最后游玩</dt><dd>{lastPlayed}</dd></>}
        </dl>
        {grades.length > 0 && <div className="player-champion-usage-grades" aria-label="本赛季成绩">{grades.map((grade) => <span key={grade}>{grade}</span>)}</div>}
      </section>}
      {!mastery && champion.count === undefined && <span>暂无该英雄使用详情</span>}
    </aside>, document.body)}
  </button>;
}

export function PlayerChampionUsageRow({
  champions,
  onSelectChampion,
}: {
  champions: PlayerChampionUsageVM[];
  onSelectChampion?: (championId: number) => void;
}) {
  if (!champions.length) return null;
  return <div className="player-champion-usage-row" aria-label="英雄使用">
    {champions.slice(0, 9).map((champion) => <ChampionUsageItem
      champion={champion}
      onSelectChampion={onSelectChampion}
      key={champion.id}
    />)}
  </div>;
}
