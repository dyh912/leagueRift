import type {
  CurrentGamePlayerStats,
  MatchRosterPlayer,
  PlayerSummaryResult,
  RemoteLiveGamePlayer,
  RemoteLiveGameSnapshot,
} from "@leaguerift/game-bridge";

export type PlayerLiveGamePhase = "checking" | "in-game" | "not-in-game" | "forbidden" | "unsupported" | "rate-limited" | "unavailable" | "error";

export function playerLiveGamePhase(snapshot?: RemoteLiveGameSnapshot, loading = false): PlayerLiveGamePhase {
  if (loading && !snapshot) return "checking";
  return snapshot?.state ?? "unavailable";
}

export function playerLiveGameMessage(phase: PlayerLiveGamePhase): string {
  switch (phase) {
    case "checking": return "正在查询当前对局...";
    case "not-in-game": return "当前暂无可查询的进行中对局";
    case "forbidden": return "当前服务器未开放该玩家的实时对局查询";
    case "unsupported": return "该区服当前无法通过实时接口查询对局";
    case "rate-limited": return "实时查询请求过于频繁，稍后自动恢复";
    case "unavailable": return "实时对局服务暂时不可用";
    case "error": return "实时对局服务暂时不可用";
    case "in-game": return "正在游戏";
  }
}

export function formatLiveGameDuration(seconds?: number): string {
  if (!Number.isFinite(seconds) || seconds == null || seconds < 0) return "进行中";
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remainingSeconds = String(total % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

export function remotePlayerToRosterPlayer(player: RemoteLiveGamePlayer): MatchRosterPlayer {
  return {
    puuid: player.puuid,
    gameName: player.gameName || "未知玩家",
    tagLine: player.tagLine,
    profileIconId: player.profileIconId,
    championId: player.championId ?? 0,
    teamId: player.teamId,
    teamPosition: player.position,
  };
}

export function summariesByPuuid(results: PlayerSummaryResult[]): Record<string, CurrentGamePlayerStats> {
  return Object.fromEntries(
    results
      .filter((result) => result.success && result.summary)
      .map((result) => [result.puuid, result.summary!]),
  );
}
