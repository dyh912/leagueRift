import { useEffect, useRef, useState } from "react";
import { Button, EmptyState, Tabs } from "../../../ui/primitives";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { buildJunglePreferenceDisplayModel, type JunglePreferenceTabKey, type JunglePreferenceViewModel } from "../JunglePreferenceViewModel";
import { JUNGLE_MAX_DETAIL_COUNT } from "../jungleSampling";
import { FirstClearAndGankSummary } from "./FirstClearAndGankSummary";
import { GankPreferenceSummary } from "./GankPreferenceSummary";
import { MapPreferenceSummary } from "./MapPreferenceSummary";
import { ObjectivesSummary } from "./ObjectivesSummary";
import { summaryText } from "./jungleSummaryText";
import { GankMap } from "./GankMap";
import { JungleMapImage } from "./JungleMapImage";
import "./JunglePresentation.css";

export function JunglePreferencePopover({ viewModel, showCopyAll, onTabChange, activeKey, onRetry }: {
  viewModel: JunglePreferenceViewModel;
  showCopyAll: boolean;
  activeKey: JunglePreferenceTabKey;
  onRetry?: () => void;
  onTabChange?: (key: JunglePreferenceTabKey) => void;
}) {
  const [copied, setCopied] = useState(false);
  const tabsViewportRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = tabsViewportRef.current;
    if (!viewport) return;
    const scrollTabs = (event: WheelEvent) => {
      if (viewport.scrollWidth <= viewport.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      viewport.scrollLeft += event.deltaY;
      event.preventDefault();
    };
    viewport.addEventListener("wheel", scrollTabs, { passive: false });
    return () => viewport.removeEventListener("wheel", scrollTabs);
  }, []);
  const resolvedKey = viewModel.tabs.some((tab) => tab.key === activeKey) ? activeKey : viewModel.activeTabKey;
  const tab = viewModel.tabs.find((entry) => entry.key === resolvedKey) ?? viewModel.tabs[0];
  const data = tab?.data;
  const display = tab && buildJunglePreferenceDisplayModel(tab);
  async function copySummary() {
    if (!data) return;
    await navigator.clipboard?.writeText(summaryText(viewModel, data, tab.objectiveTextMode));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }
  return <div className="jungle-popover">
    <div className="jungle-tabs-viewport" ref={tabsViewportRef}>
      <Tabs className="jungle-tabs" variant="segment" value={resolvedKey}
        onChange={(key) => { onTabChange?.(key as JunglePreferenceTabKey); }}
        items={viewModel.tabs.map((entry) => ({ value: entry.key, label: <span className="jungle-champion-tab">
          {entry.championId && <ChampionAssetImage id={entry.championId} width={18} height={18} alt=""/>}{entry.label}
        </span> }))}/>
    </div>
    {!data && <div className="jungle-pending-maps" aria-label="待分析地图：路线与首清">
      <GankMap size={140}/><div className="jungle-clear-map" style={{ width: 140, height: 140 }}><JungleMapImage className="jungle-gank-map-bg"/></div>
    </div>}
    {tab?.loading && !data
      ? <div className="jungle-profile-empty jungle-loading"><strong>{viewModel.diagnostics?.summariesLoaded ? "正在读取时间线..." : "正在获取战绩..."}</strong><span>已找到 {viewModel.diagnostics?.jungleSummaryCount ?? 0} 场打野记录<br/>正在读取 {viewModel.diagnostics?.detailsRequested ?? 0} / {viewModel.diagnostics?.detailLimit ?? JUNGLE_MAX_DETAIL_COUNT} 场时间线</span></div>
      : data && display ? <div className="jungle-canonical-grid">
        <GankPreferenceSummary data={data}/>
        <div className="jungle-canonical-info"><MapPreferenceSummary data={data}/><ObjectivesSummary metrics={display.objectives}/><p className="jungle-pathing-explain">{data.description}</p></div>
        <FirstClearAndGankSummary data={data}/>
        <p className="jungle-pathing-explain jungle-canonical-note">{data.description2}</p>
      </div>
      : <EmptyState className="jungle-profile-empty" title={viewModel.loading ? "正在分析打野偏好..." : viewModel.error ? "打野偏好暂不可用" : "暂无足够打野样本"} description={viewModel.error ?? "该范围暂无足够打野样本。"}/>}
    {viewModel.error && onRetry && <Button type="button" size="sm" onClick={onRetry}>重试</Button>}
    {showCopyAll && <footer className="jungle-popover-footer"><Button type="button" size="sm" disabled={!data} onClick={() => void copySummary()}>{copied ? "已复制" : "复制全部"}</Button></footer>}
  </div>;
}
