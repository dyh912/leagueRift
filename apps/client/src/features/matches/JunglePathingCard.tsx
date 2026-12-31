import { useMemo } from "react";
import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { junglePreferenceClass } from "./JunglePreferenceViewModel";
import type { JungleChampionTabsMode, JunglePreferenceData, JunglePreferenceTab, JunglePreferenceTabKey, JunglePreferenceViewModel } from "./JunglePreferenceViewModel";
import { analyzeJunglePathingProfile, buildJunglePreferenceViewModel } from "./jungleAnalysisService";
import { JunglePathingPopoverAnchor } from "./jungle/JunglePathingPopoverAnchor";
import { useJungleTabSelection } from "./jungle/useJungleTabSelection";
import { JunglePreferencePopover } from "./jungle/JunglePreferencePopover";
import { activeTabLabel, preferenceText } from "./jungle/jungleSummaryText";
import "./JunglePathingCard.css";
import { GankMap } from "./jungle/GankMap";

export { buildJungleStyleSummary } from "./jungleAnalysisService";
export type JungleTriggerMode = "full-card" | "text" | "compact-card";
export type JunglePathingPresentation = "default" | "ongoing-akari";
export type JunglePathingTab = JunglePreferenceTab;
const activeData = (viewModel: JunglePreferenceViewModel, activeKey: JunglePreferenceTabKey) => viewModel.tabs.find((tab) => tab.key === activeKey)?.data ?? null;

function JungleTrigger({
  mode,
  triggerText,
  data,
  loading,
  error,
  fullWidth,
  activeLabel,
  presentation,
  loadingText,
  championId,
}: {
  mode: JungleTriggerMode;
  triggerText?: string;
  data: JunglePreferenceData | null;
  loading: boolean;
  error?: string;
  fullWidth?: boolean;
  activeLabel: string;
  presentation: JunglePathingPresentation;
  loadingText: string;
  championId?: number;
}) {
  if (mode === "text") {
    return <span className="jungle-pathing-trigger text-mode" role="button">
      {triggerText ?? "打野偏好"}
    </span>;
  }

  if (mode === "compact-card") {
    return <span className="jungle-pathing-trigger compact-card" role="button">
      <span className="jungle-trigger-map" aria-hidden="true">
        <GankMap positionPoints={data?.maps.minuteSamples} killPoints={data?.maps.gankSamples}
          size={48} heatmap heatmapGridSize={7} heatmapCellLimit={14}/>
      </span>
      <span className="compact-copy">
        <span className="compact-title-row">
          <strong className="title">打野偏好</strong>
          <b className="mode">{activeLabel}</b>
          <em className="count">{data ? `${data.sampleCount}场` : loading ? "分析中" : "暂无"}</em>
        </span>
        <span className="compact-summary">
          <b className="pref">{data ? preferenceText(data) : loading ? loadingText : error ? "打野偏好暂不可用" : "暂无样本"}</b>
          {data && <>
            <i className="bar">|</i>
            <i className="lane top">上{data.mapPreference.topWeight}</i>
            <i className="lane mid">中{data.mapPreference.midWeight}</i>
            <i className="lane bot">下{data.mapPreference.botWeight}</i>
          </>}
        </span>
      </span>
    </span>;
  }

  if (presentation === "ongoing-akari") {
    return <span
      className={`jungle-pathing-trigger full-card ${fullWidth ? "full-width" : ""} ongoing-akari`}
      role="button"
      title="打野偏好"
      aria-label="打野偏好"
    >
      <span className="jungle-trigger-map" aria-hidden="true">
        <GankMap positionPoints={data?.maps.minuteSamples} killPoints={data?.maps.gankSamples}
          size={52} heatmap heatmapGridSize={7} heatmapCellLimit={14}/>
      </span>
      <span className="trigger-copy akari-trigger-copy">
        {data
          ? <>
            <span className="akari-trigger-headline">
              {championId ? <ChampionAssetImage id={championId} width={16} height={16} className="akari-trigger-champion" alt=""/> : null}
              <strong className="akari-trigger-games">{data.sampleCount} 场</strong>
              <i className="akari-trigger-dot">·</i>
              <b className={`akari-trigger-pref ${junglePreferenceClass(data.mapPreference.kind)}`}>{preferenceText(data)}</b>
            </span>
            <span className="akari-trigger-lanes">
              <span className="lane-top">上 {data.mapPreference.topWeight}</span>
              <i className="bar">|</i>
              <span className="lane-mid">中 {data.mapPreference.midWeight}</span>
              <i className="bar">|</i>
              <span className="lane-bot">下 {data.mapPreference.botWeight}</span>
            </span>
          </>
          : <>
            <span className="trigger-main">
              <strong>打野偏好</strong>
              <em>{loading ? "分析中" : "暂无"}</em>
            </span>
            <span className="trigger-sub">
              <b>{loading ? loadingText : error ? "打野偏好暂不可用" : "暂无样本"}</b>
            </span>
          </>}
      </span>
    </span>;
  }

  return <span className={`jungle-pathing-trigger full-card ${fullWidth ? "full-width" : ""}`} role="button">
    <span className="jungle-trigger-map" aria-hidden="true">
      <GankMap positionPoints={data?.maps.minuteSamples} killPoints={data?.maps.gankSamples}
        size={48} heatmap heatmapGridSize={7} heatmapCellLimit={14}/>
    </span>
    <span className="trigger-copy">
      <span className="trigger-main">
        <strong>打野偏好</strong>
        <em>{data ? `${data.sampleCount}场` : loading ? "分析中" : "暂无"}</em>
      </span>
      <span className="trigger-sub">
        <b>{data ? preferenceText(data) : loading ? loadingText : error ? "打野偏好暂不可用" : "暂无样本"}</b>
        {data && <i>上{data.mapPreference.topWeight} 中{data.mapPreference.midWeight} 下{data.mapPreference.botWeight}</i>}
      </span>
    </span>
  </span>;
}

export function JunglePathingTrigger({
  matches,
  details = [],
  puuid,
  championId,
  championNames,
  playerName,
  teamId,
  gameId,
  loading,
  error,
  diagnostics,
  loaded,
  showCopyAll = true,
  triggerMode = "full-card",
  triggerText,
  fullWidth,
  presentation = "default",
  championTabsMode = "current",
  profile,
  contextKey,
  onRetry,
  customTabs,
  onTabChange,
  onOpen,
}: {
  matches: RecentMatch[];
  details?: MatchDetail[];
  puuid?: string;
  championId?: number;
  championNames?: ReadonlyMap<number, string>;
  playerName?: string;
  teamId?: 100 | 200;
  gameId?: string;
  loading?: boolean;
  error?: string;
  diagnostics?: import("./jungleAnalysisRuntime").JungleAnalysisDiagnostics;
  loaded?: boolean;
  showCopyAll?: boolean;
  triggerMode?: JungleTriggerMode;
  triggerText?: string;
  fullWidth?: boolean;
  presentation?: JunglePathingPresentation;
  championTabsMode?: JungleChampionTabsMode;
  profile?: import("./jungleAnalysisService").JunglePathingProfile;
  contextKey?: string;
  onRetry?: () => void;
  customTabs?: JunglePreferenceTab[];
  currentGameSide?: "blue" | "red" | null;
  ftueTarget?: string;
  onTabChange?: (key: JunglePreferenceTabKey) => void;
  onOpen?: () => void;
}) {
  const sampleProfile = useMemo(() => !gameId && profile ? profile : analyzeJunglePathingProfile({ matches, details, puuid, gameId }), [profile, gameId, matches, details, puuid]);
  const baseViewModel = useMemo(() => buildJunglePreferenceViewModel({
    matches,
    details,
    puuid,
    championId,
    championNames,
    playerName,
    teamId,
    gameId,
    loading,
    error,
    diagnostics,
    loaded, championTabsMode, profile: sampleProfile,
  }), [sampleProfile, championTabsMode, championId, championNames, details, diagnostics, loaded, error, gameId, loading, matches, playerName, puuid, teamId]);
  const viewModel = useMemo<JunglePreferenceViewModel>(() => {
    if (!customTabs?.length) return baseViewModel;
    const activeTabKey = customTabs.some((tab) => tab.key === baseViewModel.activeTabKey)
      ? baseViewModel.activeTabKey
      : customTabs.find((tab) => tab.data)?.key ?? customTabs[0].key;
    return {
      ...baseViewModel,
      tabs: customTabs,
      activeTabKey,
      loading: baseViewModel.loading || customTabs.some((tab) => tab.loading),
    };
  }, [baseViewModel, customTabs]);
  const { activeKey, selectTab } = useJungleTabSelection(contextKey ?? `${gameId ? `game:${gameId}` : "history"}:${puuid ?? ""}`, viewModel, championId);
  const data = activeData(viewModel, activeKey);
  const changeTab = (key: JunglePreferenceTabKey) => { selectTab(key); onTabChange?.(key); if (import.meta.env.DEV) console.info("[jungle-analysis] tabChange=true networkRequest=0"); };

  return <JunglePathingPopoverAnchor presentation={presentation} onTabChange={changeTab} onOpen={onOpen}
    render={({ onTabChange }) => <JunglePreferencePopover activeKey={activeKey} onRetry={onRetry} viewModel={viewModel} showCopyAll={showCopyAll} onTabChange={onTabChange}/>}
  >
    <JungleTrigger
      mode={triggerMode}
      triggerText={triggerText}
      data={data}
      loading={viewModel.loading && !data}
      loadingText={(diagnostics?.summariesLoaded ?? 0) === 0 ? "正在获取战绩..." : "正在读取时间线..."}
      error={viewModel.error}
      fullWidth={fullWidth}
      activeLabel={activeTabLabel(viewModel, activeKey)}
      presentation={presentation}
      championId={championId}
    />
  </JunglePathingPopoverAnchor>;
}

export function JunglePathingCard(props: Parameters<typeof JunglePathingTrigger>[0]) {
  return <JunglePathingTrigger {...props}/>;
}

export function JunglePathingInfo(props: Parameters<typeof JunglePathingTrigger>[0]) {
  return <JunglePathingTrigger {...props}/>;
}
