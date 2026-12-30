import type { MatchCoreDetail, MatchDetail } from "@leaguerift/game-bridge";
import { saveMatchCoreCache, saveMatchDetailCache } from "../../match-cache";

interface MatchDetailCacheOptions {
  regionHint?: string;
  platformId?: string;
}

/** 写入本机战绩详情与时间线缓存（纯本地存储，不上报外部服务器）。 */
export function cacheAndReportMatchDetail(
  detail: MatchCoreDetail | MatchDetail,
  options: MatchDetailCacheOptions = {},
): void {
  saveMatchCoreCache({
    platformId: options.platformId ?? detail.platformId ?? "unknown",
    detail: {
      gameId: detail.gameId,
      platformId: detail.platformId,
      gameSource: detail.gameSource,
      game: detail.game,
    },
  });
  if (isFullMatchDetail(detail)) {
    saveMatchDetailCache({
      platformId: options.platformId ?? detail.platformId ?? "unknown",
      detail,
    });
  }
}

function isFullMatchDetail(detail: MatchCoreDetail | MatchDetail): detail is MatchDetail {
  return "timeline" in detail && "timelineSource" in detail;
}

/** 纯本机模式占位兼容函数：不向任何云端服务器上报对局数据。 */
export function reportMatchDetailsToCloud(
  _details: MatchDetail[],
  _options: MatchDetailCacheOptions = {},
): void {
  void _details;
  void _options;
}
