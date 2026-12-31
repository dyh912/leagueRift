import type { PlayerHistoryOpener } from "../matches/playerHistoryOpenContext";
import { normalizePlayerHistoryOpenContext } from "../matches/playerHistoryOpenContext";
import { positionName } from "../../game-data";
import { useAdvancedPlayerTags } from "./useAdvancedPlayerTags";
import { useOngoingJunglePrefetch } from "./useOngoingJunglePrefetch";
import "./OngoingPlayerCardLayout.css";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { CurrentGameSnapshot, MatchRosterPlayer } from "@leaguerift/game-bridge";
import { isJungleSummary } from "../matches/jungleAnalysisRuntime";
import { JunglePathingTrigger } from "../matches/JunglePathingCard";
import { PlayerCardTagsArea } from "./PlayerCardTagsArea";
import { PlayerChampionUsageRow } from "./PlayerChampionUsageRow";
import { PlayerHeaderCompact } from "./PlayerHeaderCompact";
import { PlayerMatchHistoryList } from "./PlayerMatchHistoryList";
import {
  normalizePuuidKey,
  type JungleAnalysisByPuuid,
  type JungleAnalysisState,
} from "../matches/jungleAnalysisService";
import {
  numberText,
  percent,
  type OngoingDisplaySettings,
  type PlayerOrderBy,
} from "./OngoingReadOnlyModel";
import {
  buildCurrentGamePlayerCardVM,
  buildCurrentGameTeamVM,
  type CurrentGamePlayerCardVM,
  type CurrentGameTeamVM,
  type PlayerCardBuildCache,
} from "./currentGameViewModel";
import { normalizeCurrentGameStore, selectCurrentGameTeamPlayers } from "./currentGameStore";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";
import type { OngoingMatchSummaryJungleContext } from "./OngoingMatchSummaryPopover";
import { savedPlayerTagsFromText, type SavedPlayerRecord } from "../saved-players/savedPlayersApi";
import { useSavedPlayerMap } from "../saved-players/useSavedPlayers";
import { SavedPlayerTagModal, type SavedPlayerTagTarget } from "../saved-players/SavedPlayerTagModal";
import type { PlayerCardTagVM } from "./playerCardTags";

const AKARI_PLAYER_CARD_WIDTH = 236;
const AKARI_COLUMN_BREAKPOINTS = [8, 7, 6, 5, 4, 3] as const;

function resolveAkariColumnCount(contentWidth: number, maxPlayersPerTeam: number) {
  const safeMaxPlayers = Math.max(1, maxPlayersPerTeam);
  if (contentWidth <= 0) return Math.min(5, safeMaxPlayers);

  const columnsByWidth = AKARI_COLUMN_BREAKPOINTS.find(
    (columns) => contentWidth > AKARI_PLAYER_CARD_WIDTH * (columns + 0.25),
  ) ?? 2;

  return Math.max(1, Math.min(columnsByWidth, safeMaxPlayers));
}

function useElementInlineSize<TElement extends HTMLElement>() {
  const ref = useRef<TElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;

    const updateWidth = () => {
      setWidth(Math.round(element.getBoundingClientRect().width));
    };

    updateWidth();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidth);
      return () => window.removeEventListener("resize", updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

const CurrentPlayerColumn = memo(function CurrentPlayerColumn({
  player,
  selected,
  championNames,
  jungleContext,
  jungleAnalysisByPuuid,
  onRequestJungleAnalysis,
  displaySettings,
  onSelectPlayer,
  onOpenPlayer,
  onOpenMatch,
  onReloadPlayer,
  onOpenEncounterMatch,
  savedRecord,
  onEditTag,
}: {
  player: CurrentGamePlayerCardVM;
  selected: boolean;
  championNames?: ReadonlyMap<number, string>;
  jungleContext: string;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleAnalysis?: (request?: string | import("../matches/jungleAnalysisRuntime").JungleRequest) => void;
  displaySettings: OngoingDisplaySettings;
  onSelectPlayer: (puuid: string) => void;
  onOpenPlayer: PlayerHistoryOpener;
  onOpenMatch: (gameId: string, item: OngoingMatchHistoryItemVM, jungle?: OngoingMatchSummaryJungleContext, player?: MatchRosterPlayer) => void;
  onReloadPlayer?: (puuid: string) => void;
  onOpenEncounterMatch?: (gameId: string) => void;
  savedRecord?: SavedPlayerRecord;
  onEditTag?: (player: CurrentGamePlayerCardVM, existing?: SavedPlayerRecord) => void;
}) {
  const advanced = useAdvancedPlayerTags(player, displaySettings.playerCardTags, displaySettings.showTags);
  const jungleDisplay = displaySettings.jungleDisplay ?? "junglers";
  useOngoingJunglePrefetch(player, jungleContext, jungleDisplay === "none" ? undefined : onRequestJungleAnalysis);
  const playerInfo: MatchRosterPlayer = { puuid: player.puuid, platformId: player.platformId, region: player.region, gameName: player.gameName, tagLine: player.tagLine, profileIconId: player.profileIconId, championId: player.championId };
  const positionContext = normalizePlayerHistoryOpenContext({ position: player.position });
  const jungleState: JungleAnalysisState | undefined = jungleAnalysisByPuuid?.[normalizePuuidKey(player.puuid)];
  const playerJungleMatches = useMemo(() => {
    if (jungleState?.matches.length) return jungleState.matches;
    return player.jungleSourceMatches;
  }, [jungleState?.matches, player.jungleSourceMatches]);
  const hasJungleHistory = jungleDisplay === "all" && player.jungleSourceMatches.some(isJungleSummary);
  const showJunglePreference = jungleDisplay !== "none" && (player.isJungle || hasJungleHistory);
  const junglePreference = showJunglePreference
    ? <JunglePathingTrigger championTabsMode="current" contextKey={`game:${jungleContext}:${normalizePuuidKey(player.puuid)}`}
      matches={playerJungleMatches}
      details={jungleState?.details}
      puuid={player.puuid}
      championId={player.championId}
      championNames={championNames}
      playerName={player.displayName}
      teamId={player.teamId}
      loading={jungleState?.loading ?? (player.isJungle && Boolean(onRequestJungleAnalysis))}
      error={jungleState?.error}
      loaded={jungleState?.loaded}
      diagnostics={jungleState?.diagnostics}
        triggerMode="full-card"
        fullWidth
        presentation="ongoing-akari"
        showCopyAll
      onOpen={() => onRequestJungleAnalysis?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, scope: "live" })}
      onRetry={() => onRequestJungleAnalysis?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, scope: "live", retry: true })}
    />
    : undefined;
  const summaryJungle = showJunglePreference
    ? {
      matches: playerJungleMatches,
      details: jungleState?.details ?? [],
      puuid: player.puuid,
      championId: player.championId,
      playerName: player.displayName,
      teamId: player.teamId,
      loading: jungleState?.loading,
      error: jungleState?.error,
      loaded: jungleState?.loaded,
      diagnostics: jungleState?.diagnostics,
      onOpen: () => onRequestJungleAnalysis?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, scope: "live" }),
      onRetry: () => onRequestJungleAnalysis?.({ puuid: player.puuid, championId: player.championId, platformId: player.platformId, scope: "live", retry: true }),
    } satisfies OngoingMatchSummaryJungleContext
    : undefined;

  const savedTagItems = useMemo(() => {
    if (!savedRecord?.tagText || player.isCurrentUser || !displaySettings.playerCardTags.showTaggedTag) return [];
    const parsedTags = savedPlayerTagsFromText(savedRecord.tagText);
    if (!parsedTags.length) return [];
    const tagVm: PlayerCardTagVM = {
      id: "tagged",
      type: "tagged",
      text: "已标记",
      className: "tagged",
      order: 20,
      tooltip: `已标记：${parsedTags.join("、")}`,
    };
    return [tagVm];
  }, [savedRecord?.tagText, player.isCurrentUser, displaySettings.playerCardTags.showTaggedTag]);
  const mergedTags = useMemo(() => {
    if (!displaySettings.showTags) return [];
    const base = savedTagItems.length
      ? player.cardTags.filter((tag) => tag.type !== "tagged")
      : player.cardTags;
    return [...base, ...savedTagItems, ...advanced.tags].sort((a, b) => a.order - b.order);
  }, [displaySettings.showTags, player.cardTags, savedTagItems, advanced.tags]);

  return <article
    className={`current-player-column tone-${player.side} score-${player.scoreTone} ${player.premadeGroupId ? `premade-group premade-group-${player.premadeGroupId.toLowerCase()}` : ""} ${player.isCurrentUser ? "self" : ""} ${selected ? "selected" : ""}`}
    onFocusCapture={() => onSelectPlayer(player.puuid)}
  >
    <PlayerHeaderCompact
      vm={player.header}
      onSelect={() => onSelectPlayer(player.puuid)}
      onOpenProfile={() => onOpenPlayer(playerInfo)}
      onOpenChampionHistory={player.championId ? () => onOpenPlayer(playerInfo, { championId: player.championId }) : undefined}
      onOpenPositionHistory={positionContext.position ? () => onOpenPlayer(playerInfo, positionContext) : undefined}
      positionLabel={positionName(player.position)}
      hasSavedTag={Boolean(savedRecord?.tagText)}
      onEditTag={!player.isCurrentUser && onEditTag && player.puuid && !player.puuid.startsWith("unknown-")
        ? () => onEditTag(player, savedRecord)
        : undefined}
    />
    <PlayerCardTagsArea
      tags={mergedTags}
      fullRow={junglePreference}
      fullRowFirst={Boolean(junglePreference)}
      maxVisible={8}
      onOpenMatch={onOpenEncounterMatch}
    />

    {displaySettings.showChampionPool && <PlayerChampionUsageRow champions={player.championUsage} onSelectChampion={(championId) => onOpenPlayer(playerInfo, { championId })}/>}

    <PlayerMatchHistoryList
      matchHistory={player.matchHistory}
      onPreview={(item) => onOpenMatch(item.gameId, item, summaryJungle, playerInfo)}
      onReload={onReloadPlayer && (() => onReloadPlayer(player.puuid))}
    />

  </article>;
});

function CurrentTeamSection({
  team,
  selectedPuuid,
  championNames,
  jungleContext,
  jungleAnalysisByPuuid,
  onRequestJungleAnalysis,
  displaySettings,
  onSelectPlayer,
  onOpenPlayer,
  onOpenMatch,
  onReloadPlayer,
  onOpenEncounterMatch,
  savedPlayersByPuuid,
  onEditTag,
}: {
  team: CurrentGameTeamVM;
  selectedPuuid: string;
  championNames?: ReadonlyMap<number, string>;
  jungleContext: string;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleAnalysis?: (request?: string | import("../matches/jungleAnalysisRuntime").JungleRequest) => void;
  displaySettings: OngoingDisplaySettings;
  onSelectPlayer: (puuid: string) => void;
  onOpenPlayer: PlayerHistoryOpener;
  onOpenMatch: (gameId: string, item: OngoingMatchHistoryItemVM, jungle?: OngoingMatchSummaryJungleContext, player?: MatchRosterPlayer) => void;
  onReloadPlayer?: (puuid: string) => void;
  onOpenEncounterMatch?: (gameId: string) => void;
  savedPlayersByPuuid: Record<string, SavedPlayerRecord>;
  onEditTag?: (player: CurrentGamePlayerCardVM, existing?: SavedPlayerRecord) => void;
}) {
  const tone = team.side;
  const winRateTone = team.summary.winRate === undefined
    ? "empty"
    : team.summary.winRate >= 0.5 ? "over" : "below";

  return <section className={`current-match-team tone-${tone}`}>
    <header className="current-team-line">
      <div className="current-team-title">
        <span className="current-team-dot"/>
        <strong>{team.title}</strong>
      </div>
      <div className="current-team-summary" aria-label={`${team.title} 平均数据`}>
        <b className={`tone-${winRateTone}`} title="平均胜率">{team.summary.winRate === undefined ? "--" : percent(team.summary.winRate)}</b>
        <span className="current-team-separator"/>
        <em title="平均 KDA">{numberText(team.summary.kda, 2)}</em>
        {team.summary.premadeLabels.length > 0 && <>
          <span className="current-team-separator"/>
          <span className="current-team-premades">
            {team.summary.premadeLabels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
          </span>
        </>}
      </div>
    </header>
    <div className="current-player-columns">
      {team.players.map((player) => <CurrentPlayerColumn
        player={player}
        selected={selectedPuuid === player.puuid}
        championNames={championNames}
        jungleContext={jungleContext}
        jungleAnalysisByPuuid={jungleAnalysisByPuuid}
        onRequestJungleAnalysis={onRequestJungleAnalysis}
        displaySettings={displaySettings}
        onSelectPlayer={onSelectPlayer}
        onOpenPlayer={onOpenPlayer}
        onOpenMatch={onOpenMatch}
        onReloadPlayer={onReloadPlayer}
        onOpenEncounterMatch={onOpenEncounterMatch}
        savedRecord={savedPlayersByPuuid[player.puuid]}
        onEditTag={onEditTag}
        key={player.puuid || `${team.id}-${player.displayName}`}
      />)}
    </div>
  </section>;
}

export function OngoingReadOnlyPanel({
  snapshot,
  loading,
  error,
  orderBy,
  selectedPuuid,
  championNames,
  jungleAnalysisByPuuid,
  onRequestJungleAnalysis,
  displaySettings,
  onSelectPlayer,
  onOpenPlayer,
  onOpenMatch,
  onReloadPlayer,
  onOpenEncounterMatch,
}: {
  snapshot?: CurrentGameSnapshot;
  loading: boolean;
  error?: string;
  orderBy: PlayerOrderBy;
  selectedPuuid: string;
  championNames?: ReadonlyMap<number, string>;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleAnalysis?: (request?: string | import("../matches/jungleAnalysisRuntime").JungleRequest) => void;
  displaySettings: OngoingDisplaySettings;
  onSelectPlayer: (puuid: string) => void;
  onOpenPlayer: PlayerHistoryOpener;
  onOpenMatch: (gameId: string, item: OngoingMatchHistoryItemVM, jungle?: OngoingMatchSummaryJungleContext, player?: MatchRosterPlayer) => void;
  onReloadPlayer?: (puuid: string) => void;
  onOpenEncounterMatch?: (gameId: string) => void;
}) {
  const playerCardBuildCache = useRef<PlayerCardBuildCache>(new Map());
  const normalizedStore = useMemo(
    () => snapshot ? normalizeCurrentGameStore(snapshot) : undefined,
    [snapshot],
  );
  const teams = useMemo<CurrentGameTeamVM[]>(() => {
    if (!normalizedStore || !snapshot) return [];
    return normalizedStore.teamOrder.map((teamId, teamIndex) => {
      const sourceTeam = snapshot.teams.find((team) => team.id === teamId);
      if (!sourceTeam) return undefined;
      const teamPlayers = selectCurrentGameTeamPlayers(normalizedStore, teamId);
      const players = teamPlayers.map((player, playerIndex) => buildCurrentGamePlayerCardVM({
        cache: playerCardBuildCache.current,
        player,
        team: sourceTeam,
        teamIndex,
        playerIndex,
        snapshot,
        championNames,
        playerCardTagSettings: displaySettings.playerCardTags,
        championUsageMode: displaySettings.showChampionPool ? displaySettings.championUsageMode : "none",
        showMatchHistoryItemBorder: displaySettings.showMatchHistoryItemBorder,
        matchHistoryLoading: loading,
      }));
      return buildCurrentGameTeamVM({
        team: { ...sourceTeam, players: teamPlayers },
        index: teamIndex,
        snapshot,
        players,
        orderBy,
        showSpecialTags: displaySettings.showTags && displaySettings.playerCardTags.showWinRateTeamTag,
      });
    }).filter((team): team is CurrentGameTeamVM => Boolean(team));
  }, [normalizedStore, snapshot, championNames, orderBy, displaySettings.playerCardTags, displaySettings.showTags, displaySettings.showChampionPool, displaySettings.championUsageMode, displaySettings.showMatchHistoryItemBorder, loading]);
  const playersCount = teams.reduce((count, team) => count + team.players.length, 0);
  const maxPlayersPerTeam = teams.reduce((count, team) => Math.max(count, team.players.length), 0);
  const [matchLayoutRef, matchLayoutWidth] = useElementInlineSize<HTMLDivElement>();
  const playerColumnCount = resolveAkariColumnCount(matchLayoutWidth, maxPlayersPerTeam);
  const matchLayoutStyle = {
    "--ongoing-player-columns": playerColumnCount,
  } as CSSProperties;
  const hasCurrentGame = Boolean(snapshot && teams.length && playersCount);
  const selfPuuid = useMemo(
    () => teams.flatMap((team) => team.players).find((player) => player.isCurrentUser)?.puuid,
    [teams],
  );
  const targetPuuids = useMemo(
    () => teams.flatMap((team) => team.players).filter((player) => !player.isCurrentUser).map((player) => player.puuid),
    [teams],
  );
  const savedPlayersByPuuid = useSavedPlayerMap(selfPuuid, targetPuuids);
  const [editingTagTarget, setEditingTagTarget] = useState<SavedPlayerTagTarget | null>(null);
  const handleEditTag = selfPuuid
    ? (player: CurrentGamePlayerCardVM, existing?: SavedPlayerRecord) => {
      setEditingTagTarget({
        targetPuuid: player.puuid,
        selfPuuid,
        region: player.region,
        platformId: player.platformId,
        gameName: player.gameName,
        tagLine: player.tagLine,
        existing,
      });
    }
    : undefined;

  return <>
    {error && <div className="ongoing-error"><strong>读取失败</strong><span>{error}</span></div>}

    {!hasCurrentGame && !error
      ? <div className="ongoing-empty">
        <strong>{loading ? "正在读取当前对局" : "等待进入英雄选择或游戏加载"}</strong>
        <span>进入选人、加载或游戏中后，会自动显示双方玩家、开黑分组和近期战绩；没有客户端返回的数据不会显示为战绩。</span>
      </div>
      : <>
        <div className="current-match-layout no-inspector" ref={matchLayoutRef} style={matchLayoutStyle}>
          <div className="current-match-board" data-player-card-count={playersCount} data-player-update-scope="puuid">
            {teams.map((team) => <CurrentTeamSection
              team={team}
              selectedPuuid={selectedPuuid}
              championNames={championNames}
              jungleContext={snapshot?.gameId ?? `draft:${snapshot?.phase ?? "unknown"}`}
              jungleAnalysisByPuuid={jungleAnalysisByPuuid}
              onRequestJungleAnalysis={onRequestJungleAnalysis}
              displaySettings={displaySettings}
              onSelectPlayer={onSelectPlayer}
              onOpenPlayer={onOpenPlayer}
              onOpenMatch={onOpenMatch}
              onReloadPlayer={onReloadPlayer}
              onOpenEncounterMatch={onOpenEncounterMatch}
              savedPlayersByPuuid={savedPlayersByPuuid}
              onEditTag={handleEditTag}
              key={team.id}
            />)}
          </div>
        </div>
        <SavedPlayerTagModal target={editingTagTarget} onClose={() => setEditingTagTarget(null)}/>
      </>}
  </>;
}
