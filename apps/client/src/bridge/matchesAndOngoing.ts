import { invoke } from "@tauri-apps/api/core";
import {
  webGameBridge,
  type CurrentGamePlayerStats,
  type CurrentGameSnapshot,
  type GameDataRegistry,
  type LeagueSnapshot,
  type MatchCoreDetail,
  type MatchDetail,
  type MatchDetailRequest,
  type MatchHistoryPage,
  type MatchTimelineDetail,
  type PlayerSummaryResult,
  type QueueMetadata,
  type RankHistorySnapshot,
  type RemoteLiveGameSnapshot,
  type SpectateLaunchResult,
} from "@leaguerift/game-bridge";
import { getOpggAssistantFixture } from "../features/ongoing/opgg/opggAssistantMock";
import type {
  ApplyOpggItemSetRequest,
  ApplyOpggRuneRequest,
  ApplyOpggSummonerSpellsRequest,
  OpggChampionAssistantRequest,
  OpggChampionAssistantVM,
  OpggMetadataDto,
  OpggRankings,
  OpggRankingsRequest,
} from "../features/ongoing/opgg/opggAssistant.types";
import {
  loadMatchCoreCache,
  loadMatchTimelineCache,
  saveMatchCoreCache,
  saveMatchTimelineCache,
} from "../match-cache";
import { runtimeWorkBudget } from "../performance/RuntimeWorkBudget";
import type { RequestPriority } from "../request-scheduler";
import { isTauri, perfLog, schedule } from "./runtime";

/** 拉取本机英雄联盟首页完整快照 */
export async function getLeagueSnapshot(): Promise<LeagueSnapshot> {
  return schedule("league-snapshot", () => {
    const revision = runtimeWorkBudget.capturePhaseRevision();
    const request = !isTauri ? webGameBridge.getLeagueSnapshot() : invoke<LeagueSnapshot>("get_league_snapshot");
    return request.then((snapshot) => {
      runtimeWorkBudget.observeSnapshotPhase(snapshot.phase, revision);
      return snapshot;
    });
  }, "normal");
}

/** 拉取当前账号的排位与历史赛季段位快照 */
export async function getRankHistorySnapshot(): Promise<RankHistorySnapshot> {
  return schedule("rank-history-snapshot", async () => {
    if (isTauri) return invoke<RankHistorySnapshot>("get_rank_history_snapshot");
    const snapshot = await webGameBridge.getLeagueSnapshot();
    return {
      platformId: snapshot.account.sgpServerId ?? snapshot.account.region,
      puuid: snapshot.account.puuid,
      ranked: snapshot.ranked,
      collectedAt: snapshot.collectedAt,
    };
  }, "normal");
}

/** 分页查询当前账号的近期战绩列表 */
export async function getMatchHistoryPage(
  begIndex: number,
  pageSize = 20,
): Promise<MatchHistoryPage> {
  return schedule(`match-history:${begIndex}:${pageSize}`, () => {
    const startedAt = performance.now();
    const request = !isTauri
      ? webGameBridge.getMatchHistoryPage(begIndex, pageSize)
      : invoke<MatchHistoryPage>("get_match_history_page", {
        begIndex,
        pageSize,
      });
    return request.then((result) => {
      perfLog("match-history", `match-history.summary.ms=${Math.round(performance.now() - startedAt)} count=${result.matches.length}`);
      return result;
    });
  }, "normal");
}

/** 查询游戏队列元数据列表 */
export async function getQueueMetadata(): Promise<QueueMetadata[]> {
  return schedule("queue-metadata", () => {
    if (!isTauri) return Promise.resolve([]);
    return invoke<QueueMetadata[]>("get_queue_metadata");
  }, "low", { cacheTtlMs: 60_000 });
}

/** 分页查询指定召唤师的近期战绩列表 */
export async function getFriendMatchHistory(
  puuid: string,
  begIndex: number,
  pageSize = 20,
  platformId?: string,
  signal?: AbortSignal,
  priority: RequestPriority = "low",
): Promise<MatchHistoryPage> {
  return schedule(`friend-history:${platformId ?? ""}:${puuid}:${begIndex}:${pageSize}`, () => {
    const startedAt = performance.now();
    const request = !isTauri
      ? webGameBridge.getFriendMatchHistory(puuid, begIndex, pageSize, platformId)
      : invoke<MatchHistoryPage>("get_friend_match_history", {
        puuid,
        begIndex,
        pageSize,
        platformId,
      });
    return request.then((result) => {
      perfLog("match-history", `match-history.summary.ms=${Math.round(performance.now() - startedAt)} count=${result.matches.length} friend=1`);
      return result;
    });
  }, priority, { signal });
}

/** 拉取当前对局完整快照 */
export async function getCurrentGameSnapshot(matchCount?: number, detailCount?: number): Promise<CurrentGameSnapshot> {
  return schedule(`current-game-snapshot:${matchCount ?? "default"}:${detailCount ?? "default"}`, () => {
    const revision = runtimeWorkBudget.capturePhaseRevision();
    const request = !isTauri
      ? webGameBridge.getCurrentGameSnapshot(matchCount, detailCount)
      : invoke<CurrentGameSnapshot>("get_current_game_snapshot", { matchCount, detailCount });
    return request.then((snapshot) => {
      runtimeWorkBudget.observeSnapshotPhase(snapshot.phase, revision);
      return snapshot;
    });
  }, "high");
}

/** 拉取当前对局十人身份轻量快照（不含战绩摘要） */
export async function getCurrentGameIdentitySnapshot(includeSgpRoster = false): Promise<CurrentGameSnapshot> {
  return schedule(`current-game-identity:${includeSgpRoster}`, () => {
    const startedAt = performance.now();
    const revision = runtimeWorkBudget.capturePhaseRevision();
    const request = !isTauri
      ? webGameBridge.getCurrentGameIdentitySnapshot()
      : invoke<CurrentGameSnapshot>("get_current_game_identity_snapshot", { includeSgpRoster });
    return request.then((result) => {
      runtimeWorkBudget.observeSnapshotPhase(result.phase, revision);
      perfLog("ongoing", `ongoing.identity.ms=${Math.round(performance.now() - startedAt)}`);
      return result;
    });
  }, "high");
}

/** 查询 OP.GG 英雄出装、符文与技能加点推荐 */
export async function getOpggChampionAssistant(
  request: OpggChampionAssistantRequest,
): Promise<OpggChampionAssistantVM> {
  const key = `opgg-champion:${request.region}:${request.mode}:${request.championId}:${request.position}:${request.tier}:${request.version ?? "latest"}`;
  return schedule(
    key,
    () => (isTauri
      ? invoke<OpggChampionAssistantVM>("get_opgg_champion_assistant", { request })
      : import.meta.env.DEV
        ? Promise.resolve(getOpggAssistantFixture(request))
        : Promise.reject(new Error("OP.GG 助手需要桌面端本地 Provider"))),
    "normal",
    { cacheTtlMs: 120_000 },
  );
}

/** 将 OP.GG 推荐符文页写入本机英雄联盟客户端 */
export async function applyOpggRunes(request: ApplyOpggRuneRequest): Promise<void> {
  if (!isTauri) throw new Error("Web 开发模式不支持写入 League Client");
  await invoke("apply_opgg_runes", { request });
}

/** 将 OP.GG 推荐召唤师技能应用到当前选人槽位 */
export async function applyOpggSummonerSpells(request: ApplyOpggSummonerSpellsRequest): Promise<void> {
  if (!isTauri) throw new Error("Web 开发模式不支持写入 League Client");
  await invoke("apply_opgg_summoner_spells", { request });
}

/** 将 OP.GG 推荐出装方案写入本机装备页 */
export async function applyOpggItemSet(request: ApplyOpggItemSetRequest): Promise<void> {
  if (!isTauri) throw new Error("Web 开发模式不支持写入 League Client");
  await invoke("apply_opgg_item_set", { request });
}

/** 查询 OP.GG 可选版本与分段筛选元数据 */
export async function getOpggMetadata(request: Pick<OpggChampionAssistantRequest, "region" | "mode">): Promise<OpggMetadataDto> {
  if (!isTauri) return { versions: [], tiers: [] };
  return schedule(`opgg-metadata:${request.region}:${request.mode}`, () => invoke<OpggMetadataDto>("get_opgg_metadata", { request }), "normal");
}

export async function getOpggRankings(request: OpggRankingsRequest): Promise<OpggRankings> {
  if (!isTauri) throw new Error("OP.GG 英雄榜需要桌面端本地 Provider");
  return schedule(`opgg-rankings:${request.region}:${request.mode}:${request.tier}:${request.version ?? "latest"}`,
    () => invoke<OpggRankings>("get_opgg_rankings", { request }), "normal", { cacheTtlMs: 120_000 });
}

/** 查询单名对局参战玩家的近期战绩统计摘要 */
export async function getCurrentGamePlayerSummary(
  puuid: string,
  matchCount = 20,
  detailCount?: number,
  platformId?: string,
  queueTag?: string,
  forceRefresh = false,
): Promise<CurrentGamePlayerStats> {
  return schedule(`current-game-summary:${platformId ?? "local"}:${queueTag ?? "all"}:${puuid}:${matchCount}:${detailCount ?? "default"}:${forceRefresh ? "refresh" : "read"}`, () => {
    if (!isTauri) {
      return webGameBridge.getCurrentGamePlayerSummary(puuid, matchCount, detailCount, platformId, queueTag);
    }
    return invoke<CurrentGamePlayerStats>("get_current_game_player_summary", {
      puuid,
      matchCount,
      detailCount,
      platformId,
      queueTag,
      forceRefresh,
    });
  }, "high", { timeoutMs: 45_000 });
}

/** 批量查询多名对局参战玩家的近期战绩摘要 */
export async function getCurrentGamePlayerSummaries(
  puuids: string[],
  fastMatchCount = 20,
  platformId?: string,
  signal?: AbortSignal,
  queueTag?: string,
): Promise<PlayerSummaryResult[]> {
  const uniquePuuids = [...new Set(puuids.filter(Boolean))];
  if (!uniquePuuids.length) return [];
  return schedule(
    `current-game-summaries:${platformId ?? "local"}:${queueTag ?? "all"}:${uniquePuuids.join(",")}:${fastMatchCount}`,
    () => (isTauri
      ? invoke<PlayerSummaryResult[]>("get_current_game_player_summaries", {
        players: uniquePuuids.map((puuid) => ({ puuid })),
        fastMatchCount,
        platformId,
        queueTag,
      })
      : webGameBridge.getCurrentGamePlayerSummaries(uniquePuuids, fastMatchCount, platformId, queueTag)),
    "high",
    { signal, timeoutMs: 18_000 },
  );
}

/** 查询指定目标玩家是否处于实时对局及其观战状态 */
export async function getRemoteLiveGame(
  puuid: string,
  platformId?: string,
  forceRefresh = false,
): Promise<RemoteLiveGameSnapshot> {
  return schedule(
    `remote-live-game:${platformId ?? ""}:${puuid}:${forceRefresh ? "refresh" : "cached"}`,
    () => (!isTauri
      ? webGameBridge.getRemoteLiveGame(puuid, platformId, forceRefresh)
      : invoke<RemoteLiveGameSnapshot>("get_remote_live_game", {
        puuid,
        platformId,
        forceRefresh,
      })),
    "normal",
  );
}

/** 启动本机英雄联盟客户端观战指定玩家 */
export async function launchRemoteSpectate(
  puuid: string,
  platformId?: string,
): Promise<SpectateLaunchResult> {
  return schedule(
    `remote-spectate:${platformId ?? ""}:${puuid}`,
    () => (!isTauri
      ? webGameBridge.launchRemoteSpectate(puuid, platformId)
      : invoke<SpectateLaunchResult>("launch_remote_spectate", { puuid, platformId })),
    "normal",
  );
}

/** 获取单局核心战绩详情（优先命中本地核心缓存） */
export async function getMatchCoreDetail(
  request: MatchDetailRequest,
  priority: RequestPriority = "interactive",
  options: { acceptCached?: (detail: MatchCoreDetail) => boolean } = {},
): Promise<MatchCoreDetail> {
  const detailRequest = request;
  const cacheKey = {
    platformId: detailRequest.platformId ?? "unknown",
    gameId: detailRequest.gameId,
  };
  const acceptedCache = () => {
    const value = loadMatchCoreCache(cacheKey);
    return value && (!options.acceptCached || options.acceptCached(value)) ? value : undefined;
  };
  const cached = acceptedCache();
  if (cached) perfLog("match-detail", `match-detail.cache-hit=1 platformId=${cacheKey.platformId} gameId=${detailRequest.gameId}`);
  return schedule(`match-core:${cacheKey.platformId}:${detailRequest.gameId}:${detailRequest.expectedSource ?? "auto"}`, () => {
    const startedAt = performance.now();
    const bridgeRequest = !isTauri
      ? webGameBridge.getMatchDetail(detailRequest)
      : invoke<MatchCoreDetail>("get_match_core_detail", { request: detailRequest });
    return bridgeRequest.then((result) => {
      saveMatchCoreCache({ platformId: cacheKey.platformId, detail: result });
      perfLog("match-detail", `match-detail.network.ms=${Math.round(performance.now() - startedAt)} platformId=${cacheKey.platformId} gameId=${cacheKey.gameId}`);
      return result;
    });
  }, priority, { timeoutMs: 12_000, retries: 1, cache: acceptedCache });
}

/** 为少数需要时间轴帧数据的调用方提供显式完整详情组合接口。 */
export async function getFullMatchDetail(request: MatchDetailRequest, priority: RequestPriority = "interactive"): Promise<MatchDetail> {
  const [core, timeline] = await Promise.all([getMatchCoreDetail(request, priority), getMatchTimeline(request, priority)]);
  return { ...core, timelineSource: timeline.timelineSource, timeline: timeline.timeline };
}

/** @deprecated 请显式使用 getMatchCoreDetail 或 getFullMatchDetail。 */
export const getMatchDetail = getFullMatchDetail;

/** 加载静态游戏数据注册表（英雄、装备、符文、召唤师技能等） */
export async function getGameDataRegistry(): Promise<GameDataRegistry> {
  return schedule(
    "game-data-registry",
    () => (!isTauri
      ? webGameBridge.getGameDataRegistry()
      : invoke<GameDataRegistry>("get_game_data_registry")),
    "critical",
  );
}

/** 按需加载单局时间线帧数据（带本地时间线缓存） */
export async function getMatchTimeline(
  request: MatchDetailRequest,
  priority: RequestPriority = "interactive",
  signal?: AbortSignal,
): Promise<MatchTimelineDetail> {
  const key = `match-timeline:${request.platformId ?? "unknown"}:${request.gameId}`;
  return schedule(
    key,
    () => (!isTauri
      ? webGameBridge.getMatchTimeline(request)
      : invoke<MatchTimelineDetail>("get_match_timeline", { request }))
      .then((result) => {
        saveMatchTimelineCache({ platformId: request.platformId ?? "unknown", timeline: result });
        return result;
      }),
    priority,
    {
      signal,
      timeoutMs: 8_000,
      retries: 1,
      cache: () => loadMatchTimelineCache({ platformId: request.platformId ?? "unknown", gameId: request.gameId }),
    },
  );
}
