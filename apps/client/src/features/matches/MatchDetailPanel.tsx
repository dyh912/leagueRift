import "./detail/MatchDetail.css";
import { ReplayActionButton } from "./replay/ReplayActionButton";
import { DryRunActionButton } from "./detail/DryRunActionButton";
import type { OngoingAnalysisDraft } from "../ongoing/analysisDraft";
import { useEffect, useMemo, useState } from "react";
import type { GameDataMetadata, MatchCoreDetail, MatchDetail, MatchRosterPlayer } from "@leaguerift/game-bridge";
import { useAppSettings } from "../settings/settings.store";
import { useMatchTimeline } from "./detail/useMatchTimeline";
import { useGameData } from "../game-data/GameDataStore";
import { readArenaAugmentIds } from "./arena/resolveArenaAugments";
import {
  emptyJungleAnalysisState,
  normalizePuuidKey,
  type JungleAnalysisByPuuid,
  type JungleAnalysisState,
} from "./jungleAnalysisService";
import {
  detailMatchPositionContext,
  detailTeamGroups,
  object,
  overviewModeFor,
  participantsFor,
  tabs,
  text,
  type DetailTab,
  type JungleRequestHandler,
} from "./detail/MatchDetailShared";
import { TeamTable } from "./detail/MatchTeamTable";
import { StatsTable } from "./detail/MatchStatsTab";
import { RunesView } from "./detail/MatchRunesTab";
import { EventsView } from "./detail/MatchEventsTab";
import { BuildView } from "./detail/MatchBuildTab";
import { MatchCardTimeline } from "./detail/MatchTimelineTab";
import { MatchAiReviewTab } from "../ai-coach/MatchAiReviewTab";
import {
  composeMatchDetail,
} from "./detail/matchDetailState";

export function MatchDetailPanel({
  detail,
  loading,
  error,
  championNames,
  augments,
  spells,
  onClose,
  inline = false,
  focusPuuid,
  onAnalyze,
  jungleAnalysisByPuuid = {},
  onRequestJungleDetails,
  onOpenPlayer,
  presentation,
}: {
  detail?: MatchDetail | MatchCoreDetail;
  loading: boolean;
  error?: string;
  championNames?: ReadonlyMap<number, string>;
  augments?: ReadonlyMap<number, unknown>;
  spells?: ReadonlyMap<number, GameDataMetadata>;
  onClose: () => void;
  inline?: boolean;
  focusPuuid?: string;
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleDetails?: JungleRequestHandler;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
  presentation?: "ongoing";
}) {
  const [tab, setTab] = useState<DetailTab>("overview");
  const autoTimeline = useAppSettings().matchHistory.loadFullDetailOnOpen;
  const { resourceState, ensureTimelineLoaded } = useMatchTimeline(detail);
  const gameData = useGameData();
  const core = resourceState.core;
  const timelineDetail = useMemo(
    () => composeMatchDetail(resourceState.core, resourceState.timeline),
    [resourceState.core, resourceState.timeline],
  );
  const participants = useMemo(() => core ? participantsFor(core) : [], [core]);
  const hideRunesForMode = useMemo(() => {
    if (!core) return false;
    const hasAugments = participants.some((player) => readArenaAugmentIds(player).length > 0);
    return overviewModeFor(detailMatchPositionContext(core), hasAugments) !== "DEFAULT";
  }, [core, participants]);
  const visibleTabs = useMemo(
    () => hideRunesForMode ? tabs.filter(([id]) => id !== "runes") : tabs,
    [hideRunesForMode],
  );
  const itemMetadata = useMemo(
    () => new Map(Object.entries(gameData.items).map(([id, item]) => [Number(id), object(item)])),
    [gameData.items],
  );
  const perkMetadata = useMemo(
    () => new Map(Object.entries(gameData.perks).map(([id, perk]) => [Number(id), perk])),
    [gameData.perks],
  );
  const augmentMetadata = useMemo(
    () => augments ?? new Map(Object.entries(gameData.augments).map(([id, entry]) => [Number(id), entry])),
    [augments, gameData.augments],
  );
  const spellMetadata = useMemo(
    () => spells ?? new Map(Object.entries(gameData.summonerSpells).map(([id, spell]) => [Number(id), spell as GameDataMetadata])),
    [gameData.summonerSpells, spells],
  );
  const teamGroups = useMemo(
    () => core ? detailTeamGroups(core, participants) : [],
    [core, participants],
  );
  useEffect(() => {
    if (tab === "events" || tab === "build" || tab === "chart" || tab === "ai-review") void ensureTimelineLoaded("interactive");
    else if (presentation !== "ongoing" && autoTimeline && detail && !("timeline" in detail)) void ensureTimelineLoaded("background");
  }, [tab, presentation, autoTimeline, detail, ensureTimelineLoaded]);
  const jungleSamplesFor = (puuid?: string): JungleAnalysisState => {
    const key = normalizePuuidKey(puuid);
    const explicit = key ? jungleAnalysisByPuuid[key] : undefined;
    if (explicit) return explicit;
    return emptyJungleAnalysisState();
  };
  useEffect(() => {
    if (hideRunesForMode && tab === "runes") setTab("overview");
  }, [hideRunesForMode, tab]);
  const content = <section className={`match-detail-panel ${inline ? "inline" : ""}`} onClick={(event) => event.stopPropagation()}>
    {!inline && <header className="match-detail-head">
      <div><span>单局分析</span><h2>{detail ? `游戏 #${detail.gameId}` : "读取对局数据"}</h2>{detail && <small>{text(object(detail.game).gameMode)} · {text(object(detail.game).gameVersion)}</small>}</div>
      <button type="button" onClick={onClose}>×</button>
    </header>}
    <div className="detail-toolbar"><nav className="detail-tabs" aria-label="战绩详情标签">{visibleTabs.map(([id, label]) => <button type="button" className={tab === id ? "active" : ""} onClick={() => setTab(id)} key={id} aria-pressed={tab === id}>{label}</button>)}</nav>
      <div className="detail-actions"><ReplayActionButton detail={core}/><DryRunActionButton detail={core} focusPuuid={focusPuuid} onAnalyze={onAnalyze}/></div>
    </div>
    <div key={presentation === "ongoing" ? tab : undefined} className="detail-content match-detail-scroll">
      {loading && <div className="empty-state">正在读取对局核心数据...</div>}
      {!loading && resourceState.timelineLoading && tab !== "overview" && tab !== "stats" && tab !== "runes" && tab !== "ai-review" && <div className="empty-state">正在按需读取时间线...</div>}
      {error && <div className="empty-state league-error-state"><strong>读取失败</strong><span>{error}</span></div>}
      {resourceState.timelineError && tab !== "overview" && tab !== "stats" && tab !== "runes" && tab !== "ai-review" && <div className="empty-state league-error-state"><strong>时间线不可用</strong><span>{resourceState.timelineError}</span></div>}
      {core && tab === "overview" && <div className="match-overview-teams">
          {teamGroups.map((teamGroup) => <TeamTable
            detail={timelineDetail ?? core}
            teamGroup={teamGroup}
            championNames={championNames}
            items={itemMetadata}
            augments={augmentMetadata}
            spells={spellMetadata}
            perks={perkMetadata}
            jungleSamplesFor={jungleSamplesFor}
            onRequestCurrentTimeline={() => void ensureTimelineLoaded("interactive")}
            currentTimelineLoading={resourceState.timelineLoading}
            currentTimelineError={resourceState.timelineError}
            onRequestJungleDetails={onRequestJungleDetails}
            onOpenPlayer={onOpenPlayer}
            presentation={presentation}
            key={teamGroup.teamIdentifier}
          />)}
      </div>}
      {core && tab === "stats" && <StatsTable participants={participants} championNames={championNames}/>}
      {core && !hideRunesForMode && tab === "runes" && <RunesView detail={core} participants={participants} perks={perkMetadata}/>}
      {timelineDetail && tab === "events" && <EventsView detail={timelineDetail} participants={participants}/>}
      {timelineDetail && tab === "build" && <BuildView detail={timelineDetail} participants={participants} items={itemMetadata}/>}
      {timelineDetail && tab === "chart" && <MatchCardTimeline detail={timelineDetail} participants={participants}/>}
      {core && tab === "ai-review" && <MatchAiReviewTab core={core} timelineDetail={timelineDetail} timelineLoading={resourceState.timelineLoading} focusPuuid={focusPuuid} championNames={championNames}/>}
    </div>
  </section>;
  return inline ? <div className="match-detail-inline">{content}</div> : <div className="match-detail-backdrop" onClick={onClose}>{content}</div>;
}
