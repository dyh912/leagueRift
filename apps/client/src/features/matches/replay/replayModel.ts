import type { MatchCoreDetail, ReplayMatchRequest, ReplayMetadata } from "@leaguerift/game-bridge";
import { number, object, text } from "../detail/MatchDetailShared";

export function replayRequestFor(detail: MatchCoreDetail): ReplayMatchRequest {
  const game = object(detail.game);
  return {
    gameId: detail.gameId,
    platformId: detail.platformId || text(game.platformId) || undefined,
    gameVersion: text(game.gameVersion) || text(game.gameVersionString),
    gameType: text(game.gameType),
    queueId: number(game.queueId) || number(game.gameQueueConfigId),
    gameEnd: number(game.gameEndTimestamp) || number(game.gameCreation) + number(game.gameDuration) * 1000,
  };
}

export function replayTooltip(metadata: ReplayMetadata): string {
  if (metadata.state === "unavailable" && metadata.reason) return metadata.reason;
  const labels = {
    checking: "检查中", download: "下载回放", watch: "观看回放",
    downloading: typeof metadata.downloadProgress === "number" && Number.isFinite(metadata.downloadProgress)
      ? `下载中 ${metadata.downloadProgress.toFixed(0)}%` : "下载中",
    incompatible: "当前版本无法观看此回放", unavailable: "当前客户端不支持此回放", error: "无法读取回放状态",
  };
  return labels[metadata.state];
}

export function replayCanAct(metadata: ReplayMetadata): boolean {
  return metadata.state === "download" || metadata.state === "watch";
}
