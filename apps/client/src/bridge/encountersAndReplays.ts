import { invoke } from "@tauri-apps/api/core";
import type {
  EncounterGameInput,
  EncounterPage,
  EncounterSummary,
  EncounterSyncResult,
  EncounteredPlayerRecord,
  ReplayConfiguration,
  ReplayMatchRequest,
  ReplayMetadata,
} from "@leaguerift/game-bridge";
import { isTauri, schedule } from "./runtime";

/** 同步遭遇对局流时的参战玩家条目 */
export interface EncounterGameflowParticipant {
  puuid: string;
  teamId: string;
}

/** 同步本机遭遇对局状态流的请求载荷 */
export interface EncounterGameflowInput {
  phase: string;
  gameId?: string;
  selfPuuid: string;
  region: string;
  platformId: string;
  queueType?: string;
  participants: EncounterGameflowParticipant[];
}

/** 将当前对局参战成员同步到本机遭遇记录状态机 */
export async function syncEncounterGameflow(input: EncounterGameflowInput): Promise<EncounterSyncResult> {
  if (!isTauri) return { recordedCount: 0, snapshotSaved: false };
  return schedule(
    `encounter-gameflow:${input.gameId ?? ""}:${input.phase}`,
    () => invoke<EncounterSyncResult>("sync_encounter_gameflow", { request: input }),
    "low",
  );
}

/** 查询当前账号与指定玩家的历史相遇汇总 */
export async function getEncounterSummary(selfPuuid: string, targetPuuid: string): Promise<EncounterSummary> {
  if (!isTauri) return { total: 0, recentGames: [] };
  return schedule(
    `encounter-summary:${selfPuuid}:${targetPuuid}`,
    () => invoke<EncounterSummary>("get_encounter_summary", {
      request: { selfPuuid, targetPuuid },
    }),
    "low",
  );
}

/** 查询指定遭遇玩家的本地索引记录 */
export async function getEncounteredPlayer(
  selfPuuid: string,
  targetPuuid: string,
  region?: string,
  platformId?: string,
): Promise<EncounteredPlayerRecord | undefined> {
  if (!isTauri) return undefined;
  return schedule(
    `encounter-player:${selfPuuid}:${targetPuuid}:${region ?? ""}:${platformId ?? ""}`,
    () => invoke<EncounteredPlayerRecord | undefined>("get_encountered_player", {
      request: { selfPuuid, targetPuuid, region, platformId },
    }),
    "low",
  );
}

/** 批量持久化历史同局相遇对局记录 */
export async function recordEncounteredGames(games: EncounterGameInput[]): Promise<number> {
  if (!isTauri || !games.length) return 0;
  const gameIds = [...new Set(games.map((game) => game.gameId))].sort().join(",");
  return schedule(
    `encounter-record:${games[0].selfPuuid}:${games[0].platformId}:${gameIds}`,
    () => invoke<number>("record_encountered_games", { request: { games } }),
    "low",
  );
}

/** 分页查询与目标玩家的历史同局记录 */
export async function queryEncounteredGames(
  selfPuuid: string,
  targetPuuid: string,
  page = 1,
  pageSize = 10,
  queueType?: string,
): Promise<EncounterPage> {
  if (!isTauri) return { data: [], page, pageSize, total: 0 };
  return schedule(
    `encounter-page:${selfPuuid}:${targetPuuid}:${page}:${pageSize}:${queueType ?? ""}`,
    () => invoke<EncounterPage>("query_encountered_games", {
      request: { selfPuuid, targetPuuid, page, pageSize, queueType },
    }),
    "normal",
  );
}

/** 删除单条本地同局相遇记录 */
export async function deleteEncounteredGame(id: number): Promise<boolean> {
  if (!isTauri) return false;
  return invoke<boolean>("delete_encountered_game", { request: { id } });
}

/** 触发本地历史战绩的遭遇记录补录 */
export async function backfillEncounters(): Promise<{ status: string; insertedCount: number }> {
  if (!isTauri) return { status: "unsupported", insertedCount: 0 };
  return schedule(
    "encounter-backfill",
    () => invoke<{ status: string; insertedCount: number }>("backfill_encounters"),
    "low",
  );
}

// 回放仅支持桌面端 LCU，绝不经由平台或云端 API 转发。
/** 读取本机英雄联盟回放系统可用配置 */
export async function getReplayConfiguration(): Promise<ReplayConfiguration> {
  if (!isTauri) return { isReplaysEnabled: false, reason: "回放仅在已连接 League Client 的桌面端可用" };
  try {
    return await invoke<ReplayConfiguration>("get_replay_configuration");
  } catch (error) {
    const reason = String(error);
    if (/unavailable|未连接|HTTP (404|405|501)/i.test(reason)) return { isReplaysEnabled: false, reason: "当前客户端不支持此回放" };
    throw error;
  }
}

/** 为指定对局创建本机回放元数据 */
export async function createReplayMetadata(request: ReplayMatchRequest): Promise<ReplayMetadata> {
  if (!isTauri) return { gameId: request.gameId, state: "unavailable" };
  return schedule(`replay-create:${request.platformId}:${request.gameId}`, () => invoke<ReplayMetadata>("create_replay_metadata", { request }), "low");
}

/** 查询指定对局的本机回放下载与就绪状态 */
export async function getReplayMetadata(gameId: string, platformId?: string): Promise<ReplayMetadata> {
  if (!isTauri) return { gameId, state: "unavailable" };
  return schedule(`replay-metadata:${platformId}:${gameId}`, () => invoke<ReplayMetadata>("get_replay_metadata", { gameId, platformId }), "low");
}

/** 下载指定对局的本机回放文件 */
export async function downloadReplay(gameId: string, platformId?: string): Promise<ReplayMetadata> {
  if (!isTauri) return { gameId, state: "unavailable" };
  return schedule(`replay-download:${platformId}:${gameId}`, () => invoke<ReplayMetadata>("download_replay", { gameId, platformId }), "interactive", { retries: 0 });
}

/** 启动本机客户端播放指定对局回放 */
export async function watchReplay(gameId: string, platformId?: string): Promise<ReplayMetadata> {
  if (!isTauri) return { gameId, state: "unavailable" };
  return schedule(`replay-watch:${platformId}:${gameId}`, () => invoke<ReplayMetadata>("watch_replay", { gameId, platformId }), "interactive", { retries: 0 });
}

/** 读取本机英雄联盟回放文件存放目录 */
export async function getReplaysPath(): Promise<unknown> {
  if (!isTauri) return undefined;
  return invoke("get_replays_path");
}
