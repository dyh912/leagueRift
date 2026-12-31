import type { OngoingAnalysisDraft } from "./analysisDraft";
import type { PlayerHistoryOpener } from "../matches/playerHistoryOpenContext";
import { useEffect, useMemo, useState } from "react";
import type {
  CurrentGameSnapshot,
  MatchRosterPlayer,
} from "@leaguerift/game-bridge";
import { OngoingOpggAssistantPanel } from "./opgg/OngoingOpggAssistantPanel";
import { OngoingReadOnlyPanel } from "./OngoingReadOnlyPanel";
import "./OngoingGamePage.css";
import type { JungleAnalysisByPuuid } from "../matches/jungleAnalysisService";
import type { OngoingDisplaySettings } from "./OngoingReadOnlyModel";
import type { OngoingOpggSettings } from "./ongoingSettings";
import {
  OngoingMatchSummaryPopover,
  type OngoingMatchSummaryJungleContext,
  type OngoingMatchSummaryState,
} from "./OngoingMatchSummaryPopover";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";
import { normalizePuuidKey } from "../matches/jungleAnalysisRuntime";
import { PageContainer, Tabs } from "../../ui/primitives";
import { OngoingPlayerSort } from "./OngoingPlayerSort";

type OngoingGamePageProps = {
  snapshot?: CurrentGameSnapshot;
  analysisDraft?: OngoingAnalysisDraft;
  onExitSimulation?: () => void;
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  onReloadPlayer?: (puuid: string) => void;
  loading: boolean;
  error?: string;
  championNames?: ReadonlyMap<number, string>;
  opggSettings: OngoingOpggSettings;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  displaySettings: OngoingDisplaySettings;
  onDisplaySettingsChange?: (settings: OngoingDisplaySettings) => void;
  onRequestJungleAnalysis?: (request?: string | import("../matches/jungleAnalysisRuntime").JungleRequest) => void;
  onOpenPlayer: PlayerHistoryOpener;
  onOpenMatch: (gameId: string, item: OngoingMatchHistoryItemVM, jungle?: OngoingMatchSummaryJungleContext, player?: MatchRosterPlayer) => void;
  onOpenEncounterMatch?: (gameId: string) => void;
  matchSummary?: OngoingMatchSummaryState;
  onCloseMatchSummary: () => void;
};

type OngoingSection = "overview" | "opgg";

export function OngoingGamePage({
  snapshot,
  analysisDraft,
  onExitSimulation,
  onAnalyze,
  onReloadPlayer,
  loading,
  error,
  championNames,
  opggSettings,
  jungleAnalysisByPuuid,
  displaySettings,
  onDisplaySettingsChange,
  onRequestJungleAnalysis,
  onOpenPlayer,
  onOpenMatch,
  onOpenEncounterMatch,
  matchSummary,
  onCloseMatchSummary,
}: OngoingGamePageProps) {
  const [section, setSection] = useState<OngoingSection>("overview");
  const [selectedPuuid, setSelectedPuuid] = useState("");
  const teams = snapshot?.teams ?? [];
  const players = useMemo(() => teams.flatMap((team) => team.players), [teams]);

  useEffect(() => {
    if (!players.length) {
      setSelectedPuuid("");
      return;
    }
    if (selectedPuuid && players.some((player) => player.puuid === selectedPuuid)) return;
    const fallback = players.find((player) => player.isCurrentUser || player.puuid === snapshot?.localPuuid) ?? players[0];
    setSelectedPuuid(fallback.puuid);
  }, [players, selectedPuuid, snapshot?.localPuuid]);

  const summaryForPopover = useMemo(() => {
    const jungle = matchSummary?.jungle;
    if (!matchSummary || !jungle) return matchSummary;
    const state = jungleAnalysisByPuuid?.[normalizePuuidKey(jungle.puuid)];
    if (!state) return matchSummary;
    return {
      ...matchSummary,
      jungle: {
        ...jungle,
        matches: state.matches.length ? state.matches : jungle.matches,
        details: state.details,
        loading: state.loading,
        error: state.error,
        loaded: state.loaded,
        diagnostics: state.diagnostics,
      },
    };
  }, [jungleAnalysisByPuuid, matchSummary]);

  return <section className="page active feature-page ongoing-game-page ui-ongoing-page">
    <PageContainer className="ongoing-page-container">
    {analysisDraft && <div className="ongoing-simulation-banner" role="status"><strong>模拟分析</strong><span>来源：游戏 #{analysisDraft.sourceGameId}</span><button type="button" onClick={onExitSimulation}>退出模拟</button></div>}
    <div className="ongoing-command-bar">
      <Tabs
        className="ongoing-section-tabs"
        variant="segment"
        value={section}
        onChange={(value) => setSection(value as OngoingSection)}
        items={[
          { value: "overview", label: <><span>▦</span><strong>对局速览</strong></> },
          { value: "opgg", label: <><span>OP</span><strong>OPGG 助手</strong></> },
        ]}
      />
      {section === "overview" && <OngoingPlayerSort settings={displaySettings} onChange={onDisplaySettingsChange}/>}
    </div>

    <OngoingMatchSummaryPopover
      summary={summaryForPopover}
      onClose={onCloseMatchSummary}
      onAnalyze={onAnalyze}
      championNames={championNames}
      jungleAnalysisByPuuid={jungleAnalysisByPuuid}
      onRequestJungleDetails={onRequestJungleAnalysis}
      onOpenPlayer={(player) => { onCloseMatchSummary(); onOpenPlayer(player); }}
    />

    {section === "opgg"
      ? <OngoingOpggAssistantPanel
        snapshot={snapshot}
        championNames={championNames}
        settings={opggSettings}
        simulation={Boolean(analysisDraft)}
      />
      : <OngoingReadOnlyPanel
        snapshot={snapshot}
        loading={loading}
        error={error}
        orderBy={displaySettings.orderBy ?? "default"}
        selectedPuuid={selectedPuuid}
        championNames={championNames}
        jungleAnalysisByPuuid={jungleAnalysisByPuuid}
        onRequestJungleAnalysis={onRequestJungleAnalysis}
        displaySettings={displaySettings}
        onSelectPlayer={setSelectedPuuid}
        onOpenPlayer={onOpenPlayer}
        onOpenMatch={onOpenMatch}
        onReloadPlayer={onReloadPlayer}
        onOpenEncounterMatch={onOpenEncounterMatch}
      />}
    </PageContainer>
  </section>;
}
