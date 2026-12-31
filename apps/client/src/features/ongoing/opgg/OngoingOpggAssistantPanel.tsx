import type { CurrentGameSnapshot } from "@leaguerift/game-bridge";
import type { OngoingOpggSettings } from "../ongoingSettings";
import { opggTierOptions } from "../ongoingSettings";
import { isOpggRequestReady } from "./opggAssistantModel";
import { opggPositionLabel } from "./opggPositionResolver";
import { OpggContextHeader } from "./OpggContextHeader";
import { OpggFilterBar } from "./OpggFilterBar";
import { OpggChampionPicker } from "./OpggChampionPicker";
import { OpggSourceBar } from "./OpggSourceBar";
import { OpggChampionRecommendations } from "./OpggChampionRecommendations";
import { OpggEmptyState } from "./OpggEmptyState";
import { OpggSkeleton } from "./OpggSkeleton";
import { OpggErrorState } from "./OpggErrorState";
import { useOpggAssistantData } from "./useOpggAssistantData";
import { useOpggApply } from "./useOpggApply";
import { useOpggAssistantView } from "./useOpggAssistantView";
import { OpggRankingBoard } from "./rankings/OpggRankingBoard";
import "./OngoingOpggAssistantPanel.css";

export function OngoingOpggAssistantPanel({ snapshot, simulation = false, championNames, settings }: {
  snapshot?: CurrentGameSnapshot; simulation?: boolean; championNames?: ReadonlyMap<number, string>; settings: OngoingOpggSettings;
}) {
  const view = useOpggAssistantView(snapshot, settings, simulation, championNames);
  const { context, showCurrent, showRankings, filters } = view;
  const { data: currentData, displayedContext, loading, transitioning, readyToApply, error, retry } = useOpggAssistantData(context, settings.enabled && !showRankings);
  const readOnlyReason = !showCurrent ? "手动浏览仅供参考，跟随当前英雄后可应用推荐。"
    : filters.version ? "指定版本的推荐仅供查阅，可切回自动版本后应用。" : undefined;
  const apply = useOpggApply({ data: currentData, context: displayedContext, settings, simulation, phase: snapshot?.phase, ready: readyToApply, championNames, readOnlyReason });
  const requestReady = isOpggRequestReady(context);
  const pendingLabel = [context.championName, context.mode === "ranked" ? opggPositionLabel(context.position) : undefined, opggTierOptions.find((option) => option.id === filters.tier)?.label].filter(Boolean).join(" · ");
  if (!settings.enabled) return <section className="opgg-assistant-panel"><OpggEmptyState title="OP.GG 助手已关闭" detail="可在设置 → 对局 → OPGG 助手中重新启用。"/></section>;
  return <section className="opgg-assistant-panel">
    <div className="opgg-assistant-toolbar">
      <nav className="opgg-assistant-nav opgg-matchup-tabs" aria-label="OP.GG 视图">
        <button type="button" aria-pressed={showRankings} onClick={() => { if (filters.mode === "hextech_aram") view.updateFilters({ mode: "ranked" }); view.setView("rankings"); }}>英雄榜</button>
        <button type="button" aria-pressed={!showCurrent && !showRankings} onClick={() => view.setView("browse")}>查英雄</button>
        {view.canOpenCurrent && <button type="button" aria-pressed={showCurrent} onClick={() => view.setView("current")}>{simulation ? "模拟英雄" : settings.autoFollowPick ? "跟随当前英雄" : "查看当前英雄"}</button>}
      </nav>
      <OpggFilterBar filters={filters} position={view.position} metadata={view.metadata} modeLocked={showCurrent} onChange={view.updateFilters} onPositionChange={view.setPosition}/>
      {!showCurrent && !showRankings && <OpggChampionPicker championId={context.championId} championNames={championNames} onSelect={view.selectChampion}/>}
      {view.metadataError && <span className="opgg-assistant-muted" role="status">OP.GG 筛选元数据暂时不可用，仍可使用自动版本查询。</span>}
    </div>
    {showRankings ? <OpggRankingBoard filters={filters} position={view.position} championNames={championNames} onSelect={view.selectChampion}/> : <>
      {(context.championId > 0 || showCurrent) && <div className="opgg-assistant-summary">
        <OpggContextHeader status={simulation && showCurrent ? "历史战绩模拟" : showCurrent ? snapshot?.phase === "champ-select" ? "正在跟随英雄选择" : "当前对局英雄" : "手动浏览 · 只读"} following={showCurrent && snapshot?.phase === "champ-select" && !simulation} context={displayedContext} data={currentData} championNames={championNames}/>
        {currentData && <OpggSourceBar meta={currentData.meta}/>}
      </div>}
      {loading && currentData && <div className="opgg-assistant-refresh-note" role="status">正在刷新 {pendingLabel}，下方暂时显示上一份数据。</div>}
      {!context.championId && <OpggEmptyState title={showCurrent ? "选择英雄后自动加载" : "选择英雄以查看推荐"}/>}
      {context.championId > 0 && !requestReady && <OpggEmptyState title="当前分路未知" detail="选择分路后加载推荐。"/>}
      {loading && !currentData && <OpggSkeleton label={`正在加载 ${pendingLabel}`}/>}
      {error && <OpggErrorState message={error} onRetry={retry}/>}
      {currentData && <OpggChampionRecommendations key={`${currentData.meta.mode}:${currentData.champion.id}`} data={currentData} apply={apply} flashPosition={settings.flashPosition} championNames={championNames} onSelectChampion={view.selectChampion} transitioning={transitioning || loading}/>}
      {apply.errors.map((message) => <div className="opgg-assistant-inline-error" role="alert" key={message}>{message}</div>)}
    </>}
  </section>;
}
