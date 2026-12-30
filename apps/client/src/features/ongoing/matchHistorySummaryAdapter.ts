import type { CurrentGameRecentMatch } from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import {
  getChampionIcon,
  getQueueName,
} from "../../shared/assets/lolAssetResolver";
import type {
  OngoingMatchHistoryItemVM,
  OngoingMatchHistorySource,
  OngoingMatchHistoryTone,
  OngoingMatchWinResult,
} from "./matchHistorySummaryVm";

type BuildOngoingMatchHistoryItemsInput = {
  summaries: CurrentGameRecentMatch[];
  puuid: string;
  championNames?: ReadonlyMap<number, string>;
  gameMode?: string;
  mapId?: number;
  source?: OngoingMatchHistorySource;
};

function normalizeTimestamp(value: number): number {
  return value < 10_000_000_000 ? value * 1000 : value;
}

function formatMatchTime(value: number): string {
  const date = new Date(normalizeTimestamp(value));
  if (Number.isNaN(date.getTime())) return "--";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hour}:${minute}`;
}

function normalizeGameMode(gameMode?: string): string {
  return (gameMode ?? "").toUpperCase();
}

function resolveMatchWinResult(match: CurrentGameRecentMatch, gameMode?: string): OngoingMatchWinResult {
  const extra = match as CurrentGameRecentMatch & {
    winResult?: string;
    endOfGameResult?: string;
    gameEndedInEarlySurrender?: boolean;
    gameEndedInSurrender?: boolean;
  };
  const explicit = (extra.winResult ?? extra.endOfGameResult ?? "").toLowerCase();
  if (explicit.includes("abort") || explicit.includes("terminated")) return "abort";
  if (explicit.includes("remake")) return "remake";
  if (normalizeGameMode(gameMode) === "PRACTICETOOL") return "na";
  return match.win ? "win" : "loss";
}

function formatOrdinalPlacement(value?: number): string {
  if (!value || value <= 0) return "?";
  return `第 ${value} 名`;
}

function resolveMatchResultText(input: {
  winResult: OngoingMatchWinResult;
  gameMode?: string;
  subteamPlacement?: number;
}): string {
  if (normalizeGameMode(input.gameMode) === "PRACTICETOOL") return "无";
  if (input.winResult === "abort") return "终止";
  if (input.winResult === "remake") return "重开";
  if (normalizeGameMode(input.gameMode) === "CHERRY") return formatOrdinalPlacement(input.subteamPlacement);
  if (input.winResult === "win") return "胜";
  if (input.winResult === "loss") return "负";
  return "无";
}

function resolveMatchResultTone(input: {
  winResult: OngoingMatchWinResult;
  gameMode?: string;
}): OngoingMatchHistoryTone {
  if (normalizeGameMode(input.gameMode) === "PRACTICETOOL") return "neutral";
  if (input.winResult === "win") return "win";
  if (input.winResult === "loss") return "loss";
  return "neutral";
}

function resolveQueueName(queueId: number, gameMode?: string, mapId?: number): string {
  return getQueueName(queueId, gameMode, mapId) || gameMode || `未知模式 ${queueId}`;
}

export function buildOngoingMatchHistoryItems({
  summaries,
  puuid,
  championNames,
  gameMode,
  mapId,
  source = "sgp",
}: BuildOngoingMatchHistoryItemsInput): OngoingMatchHistoryItemVM[] {
  return summaries.map((summary) => {
    const extra = summary as CurrentGameRecentMatch & {
      gameMode?: string;
      mapId?: number;
      source?: OngoingMatchHistorySource;
      subteamPlacement?: number;
    };
    const resolvedGameMode = extra.gameMode ?? gameMode ?? "";
    const resolvedMapId = extra.mapId ?? mapId ?? 11;
    const resolvedSource = summary.historySource ?? extra.source ?? source;
    const winResult = resolveMatchWinResult(summary, resolvedGameMode);
    const resultText = resolveMatchResultText({
      winResult,
      gameMode: resolvedGameMode,
      subteamPlacement: extra.subteamPlacement,
    });
    const tone = resolveMatchResultTone({ winResult, gameMode: resolvedGameMode });

    return {
      gameId: summary.gameId,
      source: resolvedSource,
      queueId: summary.queueId,
      queueName: resolveQueueName(summary.queueId, resolvedGameMode, resolvedMapId),
      gameMode: resolvedGameMode,
      mapId: resolvedMapId,
      gameCreation: summary.startedAt,
      timeText: formatMatchTime(summary.startedAt),
      championId: summary.championId,
      championName: championName(summary.championId, championNames),
      championIconUrl: getChampionIcon(summary.championId),
      winResult,
      resultText,
      tone,
      kills: summary.kills,
      deaths: summary.deaths,
      assists: summary.assists,
      kdaText: `${summary.kills} / ${summary.deaths} / ${summary.assists}`,
      participantPuuid: puuid,
      rawGame: summary,
    };
  });
}
