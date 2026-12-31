import { useMemo } from "react";
import type { LeagueSnapshot, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { championName, damageNumber, durationLabel, kdaRatio, profileIcon, queueName } from "../../../game-data";
import { ChampionAssetImage, ProfileAssetImage } from "../../game-data/LolAssetImage";
import { buildJungleStyleSummary } from "../JunglePathingCard";
import { percentageValue, shouldShowCreepScoreContext } from "../matchDisplayRules";
import {
  type buildOverview,
  shortDate,
} from "./filtersAndSelectors";
import {
  type QuickSummoner,
  summaryPreviewCountOptions,
} from "./typesAndConstants";

// 战绩页快速召唤师标签、摘要图预览组件。
export function QuickSummonerButton({
  summoner,
  active,
  onClick,
  onClose,
}: {
  summoner: QuickSummoner;
  active?: boolean;
  onClick: () => void;
  onClose?: () => void;
}) {
  const close = (event: { stopPropagation: () => void; preventDefault: () => void }) => {
    event.stopPropagation();
    event.preventDefault();
    onClose?.();
  };
  return <button
    type="button"
    className={`summoner-tab ${active ? "active" : ""}`}
    onClick={onClick}
  >
    <ProfileAssetImage id={summoner.profileIconId} loading="lazy" decoding="async" alt=""/>
    <span><strong>{summoner.gameName}</strong>{summoner.tagLine && <small>#{summoner.tagLine}</small>}</span>
    {summoner.kind !== "current" && onClose
      ? <i
          className="summoner-tab-close"
          role="button"
          tabIndex={0}
          aria-label={`关闭 ${summoner.gameName}`}
          onMouseDown={close}
          onClick={close}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") close(event);
          }}
        >×</i>
      : <i/>}
  </button>;
}

export function MatchSummaryPreview({
  matches,
  overview,
  account,
  championNames,
  jungleDetails = [],
  count,
  onCountChange,
  onExport,
  onClose,
}: {
  matches: RecentMatch[];
  overview: ReturnType<typeof buildOverview>;
  account?: LeagueSnapshot["account"];
  championNames?: ReadonlyMap<number, string>;
  jungleDetails?: MatchDetail[];
  count: number;
  onCountChange: (count: number) => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const previewMatches = useMemo(() => matches.slice(0, count), [count, matches]);
  const jungleStyle = useMemo(() => buildJungleStyleSummary({
    matches: previewMatches,
    details: jungleDetails,
    puuid: account?.puuid,
  }), [account?.puuid, jungleDetails, previewMatches]);
  const riotId = account?.gameName
    ? `${account.gameName}${account.tagLine ? ` #${account.tagLine}` : ""}`
    : "当前玩家";
  return <div className="summary-preview-backdrop" role="dialog" aria-modal="true" aria-label="战绩摘要图预览" onMouseDown={onClose}>
    <article className="summary-preview-modal" onMouseDown={(event) => event.stopPropagation()}>
      <header className="summary-preview-toolbar">
        <div className="summary-preview-title"><strong>战绩摘要图预览</strong><span>当前页 {overview.games} 场 · {overview.wins} 胜 {overview.losses} 负</span></div>
        <div className="summary-preview-actions">
          <div className="summary-preview-count" aria-label="选择摘要图场次数量">
            {summaryPreviewCountOptions.map((option) => <button
              type="button"
              className={count === option ? "active" : ""}
              onClick={() => onCountChange(option)}
              disabled={option > matches.length}
              key={option}
            >{option} 场</button>)}
          </div>
          <button type="button" className="summary-preview-export" onClick={onExport} disabled={!previewMatches.length}>导出 PNG</button>
          <button type="button" className="summary-preview-close" onClick={onClose} aria-label="关闭摘要图预览">×</button>
        </div>
      </header>
      <section className="summary-poster">
        <header className="summary-poster-head">
          <div className="summary-poster-player">
            <img src={profileIcon(account?.profileIconId)} loading="lazy" decoding="async" alt=""/>
            <div>
              <span>LeagueRift 战绩摘要</span>
              <h2>{riotId}</h2>
              <small>{account?.region ?? "本地账号"} · 最近 {previewMatches.length} 场</small>
            </div>
          </div>
          <dl className="summary-poster-stats">
            <div><dt>胜率</dt><dd>{overview.winRate}%</dd></div>
            <div><dt>平均 KDA</dt><dd>{overview.averageKda}</dd></div>
            <div><dt>参团率</dt><dd>{overview.participation}%</dd></div>
            {overview.showCreepScore && <div><dt>补刀/分</dt><dd>{overview.csPerMinute}</dd></div>}
          </dl>
        </header>
        <div className="summary-poster-champions">
          {overview.champions.slice(0, 5).map(([championId, stats]) => <span key={championId}>
            <ChampionAssetImage id={championId} loading="lazy" decoding="async" alt=""/>
            <b>{championName(championId, championNames)}</b>
            <small>{stats.games} 场</small>
          </span>)}
        </div>
        {jungleStyle && <section className="summary-poster-jungle">
          <div>
            <span>{jungleStyle.title}</span>
            <strong>{jungleStyle.shortText}</strong>
            <small>{jungleStyle.sampleCount} 场时间线样本</small>
          </div>
          <p>{jungleStyle.mapText}</p>
          <p>{jungleStyle.earlyText}</p>
          <p>{jungleStyle.objectiveText}</p>
        </section>}
        <div className="summary-poster-list">
          {previewMatches.map((match) => <div className={`summary-poster-row ${match.win ? "win" : "loss"}`} key={match.gameId}>
            <strong>{match.win ? "胜利" : "失败"}</strong>
            <ChampionAssetImage id={match.championId} loading="lazy" decoding="async" alt=""/>
            <div className="summary-poster-main">
              <b>{championName(match.championId, championNames)}</b>
              <span>{queueName(match)} · {durationLabel(match.durationSeconds)} · {shortDate(match.startedAt)}</span>
            </div>
            <div className="summary-poster-kda">
              <b>{match.kills} / {match.deaths} / {match.assists}</b>
              <span>{kdaRatio(match)} KDA</span>
            </div>
            <div className="summary-poster-metrics">
              <span>参团 {percentageValue(match.killParticipation)}%</span>
              <span>伤害 {damageNumber(match.damageToChampions)}</span>
              {shouldShowCreepScoreContext(match) && <span>CS {(match.creepScore / Math.max(1, match.durationSeconds / 60)).toFixed(1)}/分</span>}
            </div>
          </div>)}
        </div>
      </section>
    </article>
  </div>;
}
