import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { useEffect, useMemo, useState } from "react";
import type { MatchDetail } from "@leaguerift/game-bridge";
import { matchGoldK, damageNumber } from "../../../game-data";
import { MatchCardStatsLine, matchDetailHasStatsLine } from "../MatchCardStatsLine";
import { normalizeClassicParticipant } from "../classic/model/normalizeClassicParticipant";
import { detailIsCherrySubteam, detailTeamGroups, lineColors, number, participantTeamIdentifier, playerRiotId, timelineFrames, type ChartMetric, type DetailPlayer, type Json, type TimelineViewMode } from "./MatchDetailShared";

import { chartMetrics, timelineMetricAvailable, timelineMetricValue } from "./matchTimelineMetrics";

export function ChartView({ detail, participants }: { detail: MatchDetail; participants: DetailPlayer[] }) {
  const frames = timelineFrames(detail);
  const [metric, setMetric] = useState<ChartMetric>("gold");
  const chartTeamGroups = useMemo(
    () => detailTeamGroups(detail, participants).filter((group) => group.participants.length > 0),
    [detail, participants],
  );
  const defaultTeamIds = useMemo(
    () => chartTeamGroups.map((group) => group.teamIdentifier),
    [chartTeamGroups],
  );
  const [teams, setTeams] = useState<Set<string>>(() => new Set(defaultTeamIds));
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const availableMetrics = new Set(chartMetrics.filter(([id]) => timelineMetricAvailable(frames, participants.map((p) => number(p.participantId)), id)).map(([id]) => id));
  const effectiveMetric = availableMetrics.has(metric) ? metric : "gold";
  const metricValue = (frame: Json, participantId: number) => timelineMetricValue(frame, participantId, effectiveMetric)!;

  useEffect(() => {
    setTeams((current) => {
      const available = new Set(defaultTeamIds);
      const next = new Set([...current].filter((teamId) => available.has(teamId)));
      return next.size ? next : new Set(defaultTeamIds);
    });
  }, [defaultTeamIds]);

  const playerSeries = participants.map((player, index) => {
    const normalizedPlayer = normalizeClassicParticipant(player);
    return {
    id: normalizedPlayer.participantId,
    name: normalizedPlayer.riotId || playerRiotId(player),
    championId: normalizedPlayer.championId,
    teamIdentifier: participantTeamIdentifier(player, detailIsCherrySubteam(detail)),
    color: lineColors[index % lineColors.length],
    values: frames.map((frame) => metricValue(frame, normalizedPlayer.participantId)),
  }; });
  const teamSeries = chartTeamGroups.map((group, index) => ({
    id: group.teamIdentifier,
    name: group.isCherrySubteam
      ? `${group.label}平均`
      : group.teamId === 100 ? "蓝队平均" : "红队平均",
    color: group.isCherrySubteam
      ? lineColors[index % lineColors.length]
      : group.teamId === 100 ? "#438fff" : "#ff5c64",
    values: frames.map((frame) => {
      return group.participants.reduce((sum, player) => sum + metricValue(frame, number(player.participantId)), 0) / Math.max(1, group.participants.length);
    }),
  }));
  const visible = [
    ...teamSeries.filter((series) => teams.has(series.id)),
    ...playerSeries.filter((series) => selected.has(series.id)),
  ];
  const rawMaximum = Math.max(1, ...visible.flatMap((series) => series.values));
  const roughStep = rawMaximum / 6;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalizedStep = roughStep / magnitude;
  const step = (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10) * magnitude;
  const maximum = Math.ceil(rawMaximum / step) * step;
  const plot = { left: 86, right: 944, top: 36, bottom: 448 };
  const xFor = (index: number) => plot.left + index * ((plot.right - plot.left) / Math.max(1, frames.length - 1));
  const yFor = (value: number) => plot.bottom - value / maximum * (plot.bottom - plot.top);
  const points = (values: number[]) => values.map((value, index) => `${xFor(index)},${yFor(value)}`).join(" ");
  const yTicks = Array.from({ length: Math.round(maximum / step) + 1 }, (_, index) => step * index);
  const xTickIndexes = Array.from(new Set(Array.from({ length: 7 }, (_, index) =>
    Math.min(frames.length - 1, Math.round(index * Math.max(0, frames.length - 1) / 6)))));
  const frameMinute = (index: number) => Math.round(number(frames[index]?.timestamp) / 60000);
  const togglePlayer = (id: number) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const toggleTeam = (id: string) => setTeams((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const allSelected = playerSeries.length > 0 && selected.size === playerSeries.length;
  const metricLabel = chartMetrics.find(([id]) => id === effectiveMetric)![1];

  return <div className="chart-layout match-timeline-chart">
    <div className="chart-panel match-timeline-chart-panel">
      <h4>{metricLabel}增长曲线</h4>
      <svg viewBox="0 0 980 520" preserveAspectRatio="none" role="img" aria-label={`${metricLabel}对局数据曲线`}>
        {yTicks.map((tick) => <g key={tick}><line x1={plot.left} y1={yFor(tick)} x2={plot.right} y2={yFor(tick)}/><text className="axis-label y" x={plot.left - 10} y={yFor(tick) + 3} textAnchor="end">{metric === "gold" ? matchGoldK(tick) : damageNumber(tick)}</text></g>)}
        {xTickIndexes.map((index) => <g key={index}><line x1={xFor(index)} y1={plot.top} x2={xFor(index)} y2={plot.bottom}/><text className="axis-label" x={xFor(index)} y={plot.bottom + 22} textAnchor="middle">{frameMinute(index)}min</text></g>)}
        <text className="axis-title" x="24" y="242" transform="rotate(-90 24 242)" textAnchor="middle">{metricLabel}</text>
        <text className="axis-title" x={(plot.left + plot.right) / 2} y="508" textAnchor="middle">游戏时间</text>
        {visible.map((series) => <g key={series.name}>
          <polyline points={points(series.values)} style={{ stroke: series.color }}/>
          {series.values.map((value, index) => <circle cx={xFor(index)} cy={yFor(value)} r="2.4" style={{ fill: series.color }} key={index}><title>{series.name} · {frameMinute(index)} 分钟 · {metric === "gold" ? matchGoldK(value) : damageNumber(value)} {metricLabel}</title></circle>)}
        </g>)}
      </svg>
      {!visible.length && <div className="chart-empty">请选择队伍平均或玩家</div>}
    </div>
    <aside className="chart-controls match-timeline-chart-controls">
      <strong>数据类型</strong>
      {chartMetrics.map(([id, label]) => <label key={id} title={availableMetrics.has(id) ? undefined : "该场未返回该时间线数据"}><input type="radio" name="metric" disabled={!availableMetrics.has(id)} checked={effectiveMetric === id} onChange={() => setMetric(id)}/><span>{label}</span></label>)}
      {(!availableMetrics.has("damageDealt") || !availableMetrics.has("damageTaken")) && <small>该场未返回部分伤害时间线数据</small>}
      <hr/><strong>队伍平均</strong>
      {teamSeries.map((team) => <label key={team.id}><input type="checkbox" checked={teams.has(team.id)} onChange={() => toggleTeam(team.id)}/><i style={{ background: team.color }}/><span>{team.name}</span></label>)}
      <hr/><strong>玩家</strong>
      <label><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(playerSeries.map((player) => player.id)))}/><span>全选</span></label>
      {playerSeries.map((player) => <label title={player.name} key={player.id}><input type="checkbox" checked={selected.has(player.id)} onChange={() => togglePlayer(player.id)}/><i style={{ background: player.color }}/><ChampionAssetImage id={player.championId} alt=""/><span>{player.name}</span></label>)}
    </aside>
  </div>;
}

export function MatchCardTimeline({ detail, participants }: { detail: MatchDetail; participants: DetailPlayer[] }) {
  const [view, setView] = useState<TimelineViewMode>("diff-line-chart");
  const canShowStatsLine = matchDetailHasStatsLine(detail);

  useEffect(() => {
    if (!canShowStatsLine && view === "stats-line") setView("diff-line-chart");
  }, [canShowStatsLine, view]);

  return <div className="match-card-timeline">
    {canShowStatsLine && <div className="timeline-view-tabs" role="tablist" aria-label="时间线视图">
      <button
        type="button"
        className={view === "diff-line-chart" ? "active" : ""}
        onClick={() => setView("diff-line-chart")}
      >差距线图</button>
      <button
        type="button"
        className={view === "stats-line" ? "active" : ""}
        onClick={() => setView("stats-line")}
      >属性时间线</button>
    </div>}
    {view === "stats-line" && canShowStatsLine
      ? <MatchCardStatsLine detail={detail} participants={participants}/>
      : <ChartView detail={detail} participants={participants}/>}
  </div>;
}
