import { useEffect, useMemo, useRef, lazy, Suspense } from "react";
import { createPortal } from "react-dom";
import type { GameDataMetadata, MatchCoreDetail, MatchDetail, MatchRosterPlayer, RecentMatch } from "@leaguerift/game-bridge";
import { participantsFor } from "../matches/detail/MatchDetailShared";
import { participantPuuid } from "../matches/jungleRoleResolver";
import { OngoingMatchSummaryHeader } from "./OngoingMatchSummaryHeader";
import { MatchHistoryPresentation } from "../matches/MatchHistoryPresentation";
import { useGameData } from "../game-data/GameDataStore";
import type { JungleAnalysisByPuuid } from "../matches/jungleAnalysisService";
import type { JungleRequestHandler } from "../matches/detail/MatchDetailShared";
import type { OngoingAnalysisDraft } from "./analysisDraft";
import { ongoingMatchDetailVm } from "./ongoingMatchDetailVm";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";
import "./styles/OngoingMatchDetail.css";

const MatchDetailPanel = lazy(() => import("../matches/MatchDetailPanel").then((module) => ({ default: module.MatchDetailPanel })));

type Json = Record<string, unknown>;

export type OngoingMatchSummaryJungleContext = {
  matches: RecentMatch[];
  details: MatchDetail[];
  puuid?: string;
  championId?: number;
  playerName?: string;
  teamId?: 100 | 200;
  loading?: boolean;
  error?: string;
  loaded?: boolean;
  diagnostics?: import("../matches/jungleAnalysisRuntime").JungleAnalysisDiagnostics;
  onOpen?: () => void;
  onRetry?: () => void;
};

export type OngoingMatchSummaryState = {
  item: OngoingMatchHistoryItemVM;
  player?: MatchRosterPlayer;
  detail?: MatchCoreDetail | MatchDetail;
  jungle?: OngoingMatchSummaryJungleContext;
  loading: boolean;
  error?: string;
};

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function numeric(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function compactNumber(value: number | undefined): string {
  if (value === undefined) return "—";
  return Math.round(value).toLocaleString("zh-CN");
}

function durationText(value: number | undefined): string {
  if (value === undefined || value <= 0) return "—";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function detailMetrics(item: OngoingMatchHistoryItemVM, detail?: MatchCoreDetail | MatchDetail) {
  const raw = object(item.rawGame);
  const validDetail = detail?.gameId === item.gameId && detail.gameSource === item.source ? detail : undefined;
  const game = object(validDetail?.game);
  const participant = item.participantPuuid && validDetail ? participantsFor(validDetail).find((candidate) =>
    participantPuuid(candidate) === item.participantPuuid) : undefined;
  const stats = object(participant?.stats);
  const kills = numeric(stats.kills);
  const deaths = numeric(stats.deaths);
  const assists = numeric(stats.assists);
  const creepScore = numeric(stats.totalMinionsKilled);
  const neutralCreepScore = numeric(stats.neutralMinionsKilled);
  return {
    kda: kills !== undefined && deaths !== undefined && assists !== undefined
      ? `${kills} / ${deaths} / ${assists}`
      : item.kdaText,
    damage: compactNumber(numeric(stats.totalDamageDealtToChampions) ?? numeric(raw.damageToChampions)),
    cs: compactNumber(creepScore === undefined && neutralCreepScore === undefined
      ? numeric(raw.creepScore)
      : (creepScore ?? 0) + (neutralCreepScore ?? 0)),
    gold: compactNumber(numeric(stats.goldEarned) ?? numeric(raw.goldEarned)),
    duration: durationText(numeric(game.gameDuration) ?? numeric(raw.durationSeconds)),
    hasDetailMetrics: Boolean(participant),
  };
}

export function OngoingMatchSummaryPopover({
  summary, onClose, onAnalyze, championNames, jungleAnalysisByPuuid, onRequestJungleDetails, onOpenPlayer,
}: {
  summary?: OngoingMatchSummaryState;
  onClose: () => void;
  onAnalyze?: (draft: OngoingAnalysisDraft) => void;
  championNames?: ReadonlyMap<number, string>;
  jungleAnalysisByPuuid?: JungleAnalysisByPuuid;
  onRequestJungleDetails?: JungleRequestHandler;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
}) {
  const dialog = useRef<HTMLElement>(null);
  const pressedBackdrop = useRef(false);
  const closeCallback = useRef(onClose);
  closeCallback.current = onClose;
  const match = useMemo(() => summary ? ongoingMatchDetailVm(summary.item, summary.detail) : undefined, [summary]);
  const gameData = useGameData();
  const metadata = useMemo(() => ({
    items: new Map(Object.entries(gameData.items).map(([id, value]) => [Number(id), value as GameDataMetadata])),
    perks: new Map(Object.entries(gameData.perks).map(([id, value]) => [Number(id), value])),
    spells: new Map(Object.entries(gameData.summonerSpells).map(([id, value]) => [Number(id), value as GameDataMetadata])),
    augments: new Map(Object.entries(gameData.augments).map(([id, value]) => [Number(id), value])),
  }), [gameData]);
  const isOpen = Boolean(summary);
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeCallback.current(); }
      if (event.key === "Tab") {
        const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input, select, textarea, [tabindex="0"]') ?? [])
          .filter((element) => element.getClientRects().length > 0);
        const first = controls[0];
        const last = controls.at(-1);
        if (!first) { event.preventDefault(); dialog.current?.focus(); }
        else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => { document.removeEventListener("keydown", onKeyDown, true); if (previous?.isConnected) previous.focus(); };
  }, [isOpen]);
  if (!summary) return null;

  const { item } = summary;
  const metrics = detailMetrics(item, summary.detail);
  const validDetail = summary.detail?.gameId === item.gameId && summary.detail.gameSource === item.source ? summary.detail : undefined;
  const detailError = summary.error ?? (!summary.loading && summary.detail && !validDetail
    ? "返回的对局编号或数据来源与所选战绩不一致，请重新打开。"
    : !summary.loading && !validDetail ? "本局完整数据暂不可用，请重新打开。" : undefined);
  return createPortal(<div className="ongoing-match-detail-backdrop"
    onPointerDown={(event) => { pressedBackdrop.current = event.button === 0 && event.target === event.currentTarget; }}
    onPointerCancel={() => { pressedBackdrop.current = false; }}
    onClick={(event) => {
      if (pressedBackdrop.current && event.target === event.currentTarget) onClose();
      pressedBackdrop.current = false;
    }}>
    <section ref={dialog} tabIndex={-1} className={`ongoing-match-detail-dialog ${item.tone}`} role="dialog" aria-modal="true" aria-label="对局战绩详情">
      <button type="button" className="ongoing-match-detail-close" onClick={onClose} aria-label="关闭战绩详情" title="关闭战绩详情">×</button>
      <div className="ongoing-match-detail-scroll">
        <MatchHistoryPresentation standalone>
        <OngoingMatchSummaryHeader item={item} match={match} metrics={metrics} metadata={metadata}
          championNames={championNames} onOpenPlayer={onOpenPlayer}/>
        {!summary.loading && !summary.error && validDetail && !match && <p className="ongoing-match-detail-status" role="status">本局缺少所选玩家的详细数据，保留战绩列表摘要。</p>}
        <Suspense fallback={<p className="ongoing-match-detail-status">正在加载战绩详情组件…</p>}>
          <MatchDetailPanel key={`${item.source}:${validDetail?.platformId ?? ""}:${item.gameId}:${item.participantPuuid}`}
            detail={validDetail} loading={summary.loading} error={detailError} inline presentation="ongoing"
            onAnalyze={onAnalyze}
            championNames={championNames} focusPuuid={item.participantPuuid} onClose={onClose}
            jungleAnalysisByPuuid={jungleAnalysisByPuuid} onRequestJungleDetails={onRequestJungleDetails} onOpenPlayer={onOpenPlayer}/>
        </Suspense>
        </MatchHistoryPresentation>
      </div>
    </section>
  </div>, document.body);
}
