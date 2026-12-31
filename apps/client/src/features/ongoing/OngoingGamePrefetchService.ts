import { OngoingReadCache } from "./OngoingReadCache";
import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameSnapshot,
  EncounterSummary,
  PlayerSummaryResult,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  getCurrentGameIdentitySnapshot,
  getCurrentGamePlayerSummary,
  getPlayerSummonerIdentity,
} from "../../bridge";
import { filterStatsByQueue, saveSummaryCache } from "./ongoingSummaryCache";
import { defaultPremadeMatchThreshold, FAST_MATCH_COUNT } from "./ongoingSettings";
import {
  currentGameStoreToSnapshot,
  normalizeCurrentGameStore,
  updateCurrentGamePlayer,
  type CurrentGameStore,
} from "./currentGameStore";
import {
  canContinueLiveSummary,
  cloneSnapshot,
  isEmptySummaryError,
  countLoadedSummaries,
  countResolved,
  mergeIdentitySnapshot,
  ongoingRefreshIntervalMs,
  prepareSummaryLoadingWithRetention,
  publishSnapshot,
  retainLoadingRoster,
  snapshotGameKey,
  snapshotPlayers,
  type PlayerSummaryPatch,
  type RefreshOptions,
  type SnapshotListener,
} from "./prefetch/snapshotHelpers";
import {
  prefetchDynamicEncounters,
  prefetchEncounterSummaries,
  syncEncounterFlow,
  type EncounterPrefetchContext,
} from "./prefetch/encounters";
import {
  prefetchPlayerIdentities,
  prefetchPlayerProfiles,
  type CachedPlayerIdentity,
  type CachedPlayerProfile,
  type ProfilePrefetchContext,
} from "./prefetch/profiles";
import {
  prefetchSummaries,
  scheduleDeepSummaries,
  type SummaryPrefetchContext,
} from "./prefetch/summaries";
import {
  mergeInferredPremadeGroups,
  mergeInMemoryDynamicEncounters,
  resolveOngoingQueueTag,
} from "./prefetch/inferredPremades";

export { ongoingRefreshIntervalMs };

/** 实时与模拟对局十人战绩摘要、资料与遭遇记录的分级预取编排服务 */
export class OngoingGamePrefetchService {
  private snapshot?: CurrentGameSnapshot;
  private currentGameStore?: CurrentGameStore;
  private summaryPlatform?: string;
  private summaryCachePlatform?: string;
  private summaryQueueTag?: string;
  private currentMode: "live" | "simulation" = "live";
  private snapshotKey = "";
  private summaryConfigKey = "";
  private refreshId = 0;
  private summaryAbort = new AbortController();
  private identityRequestId = 0;
  private summaryReads = new OngoingReadCache<CurrentGamePlayerStats>();
  private deepSummaryReads = new OngoingReadCache<void>();
  private fastSummaryReads = new OngoingReadCache<PlayerSummaryResult>();
  private premadeMatchThreshold = defaultPremadeMatchThreshold;
  private summaryTtlMs = 30 * 60_000;
  private profileInFlight = new Map<string, Promise<void>>();
  private masteryInFlight = new Map<string, Promise<void>>();
  private profilePrefetch?: { key: string; promise: Promise<void> };
  private profileCache = new Map<string, CachedPlayerProfile>();
  private identityCache = new Map<string, CachedPlayerIdentity>();
  private identityInFlight = new Map<string, Promise<void>>();
  private identityReads = new OngoingReadCache<Awaited<ReturnType<typeof getPlayerSummonerIdentity>>>();
  private profileRetryAfter = new Map<string, number>();
  private encounterSummaryInFlight = new Map<string, Promise<EncounterSummary>>();
  private encounterSummaryCache = new Map<string, { summary: EncounterSummary; expiresAt: number }>();
  private encounterHistoryReads = new OngoingReadCache<RecentMatch[]>();
  private pendingPlayerSummaryPatches = new Map<string, Partial<CurrentGamePlayer>>();
  private retryingPlayers = new Map<string, AbortSignal>();
  private retrySummary?: (puuid: string) => Promise<void>;
  private summaryFlushHandle: number | undefined;
  private summaryFlushListener?: SnapshotListener;

  reset(): void {
    this.summaryAbort.abort();
    this.summaryAbort = new AbortController();
    this.refreshId += 1;
    this.identityRequestId += 1;
    this.snapshot = undefined;
    this.currentGameStore = undefined;
    this.snapshotKey = "";
    this.summaryConfigKey = "";
    this.retrySummary = undefined;
    this.retryingPlayers.clear();
    this.encounterSummaryInFlight.clear();
    this.encounterSummaryCache.clear();
    this.encounterHistoryReads.clear();
    this.summaryReads.clear();
    this.deepSummaryReads.clear();
    this.fastSummaryReads.clear();
    this.identityReads.clear();
    this.identityInFlight.clear();
    this.identityCache.clear();
    this.profileCache.clear();
    this.profileRetryAfter.clear();
    this.pendingPlayerSummaryPatches.clear();
    this.profileInFlight.clear();
    this.masteryInFlight.clear();
    this.profilePrefetch = undefined;
    if (this.summaryFlushHandle !== undefined) {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.summaryFlushHandle);
      else clearTimeout(this.summaryFlushHandle);
      this.summaryFlushHandle = undefined;
    }
    this.summaryFlushListener = undefined;
  }

  async refresh({
    settings,
    onSnapshot,
  }: RefreshOptions): Promise<CurrentGameSnapshot> {
    const startedAt = performance.now();
    const identityRequestId = this.identityRequestId + 1;
    this.identityRequestId = identityRequestId;
    const identity = await getCurrentGameIdentitySnapshot(settings.enabled);
    if (identityRequestId !== this.identityRequestId) {
      return cloneSnapshot(this.snapshot ?? identity);
    }
    return this.hydrateSnapshot(identity, { settings, onSnapshot }, "live", startedAt);
  }

  refreshLive(options: RefreshOptions): Promise<CurrentGameSnapshot> {
    return this.refresh(options);
  }

  hydrateDraftSnapshot(snapshot: CurrentGameSnapshot, options: RefreshOptions): Promise<CurrentGameSnapshot> {
    return Promise.resolve(this.hydrateSnapshot(snapshot, options, "simulation", performance.now()));
  }

  reloadPlayer(puuid: string): Promise<void> {
    return this.retrySummary?.(puuid) ?? Promise.resolve();
  }

  private async reloadPlayerSummary(
    puuid: string,
    matchCount: number,
    queueId: number | undefined,
    queueScope: RefreshOptions["settings"]["queueScope"],
    onSnapshot: SnapshotListener,
  ): Promise<void> {
    const player = this.currentGameStore?.playersByPuuid[puuid];
    if (!player || (!player.summaryError && !player.deepError) || player.deepLoading
      || this.retryingPlayers.has(puuid)) return;
    const signal = this.summaryAbort.signal;
    const { summaryPlatform, summaryCachePlatform, summaryQueueTag } = this;
    this.retryingPlayers.set(puuid, signal);
    const hasPreview = Boolean(player.stats?.recent.length);
    this.updatePlayerSummary(puuid, hasPreview ? { deepLoading: true } : { status: "loading" }, onSnapshot);
    try {
      const stats = await getCurrentGamePlayerSummary(puuid, matchCount, 0, summaryPlatform, summaryQueueTag, true);
      if (signal.aborted) return;
      const filtered = filterStatsByQueue(stats, queueId, queueScope);
      if ((filtered?.recent.length ?? 0) < (player.stats?.recent.length ?? 0)) {
        this.updatePlayerSummary(puuid, { deepLoading: false, deepError: "补充战绩未返回完整样本" }, onSnapshot);
        return;
      }
      this.updatePlayerSummary(puuid, { stats: filtered, requestedCount: matchCount }, onSnapshot);
      const key = `${this.refreshId}:${this.snapshotKey}:${puuid}:${matchCount}`;
      this.deepSummaryReads.remember(key, undefined, this.summaryTtlMs);
      saveSummaryCache(puuid, matchCount, stats, summaryCachePlatform, summaryQueueTag);
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : String(error);
      this.updatePlayerSummary(puuid, hasPreview
        ? { deepLoading: false, deepError: message }
        : { error: message, empty: isEmptySummaryError(message) }, onSnapshot);
    } finally {
      if (this.retryingPlayers.get(puuid) === signal) this.retryingPlayers.delete(puuid);
    }
  }

  private profileContext(): ProfilePrefetchContext {
    return {
      getSnapshot: () => this.snapshot,
      getStore: () => this.currentGameStore,
      getRefreshId: () => this.refreshId,
      getSnapshotKey: () => this.snapshotKey,
      profileInFlight: this.profileInFlight,
      masteryInFlight: this.masteryInFlight,
      profileCache: this.profileCache,
      profileRetryAfter: this.profileRetryAfter,
      identityCache: this.identityCache,
      identityInFlight: this.identityInFlight,
      identityReads: this.identityReads,
      applyPlayerPatch: (puuid, patch, onSnapshot) => {
        if (!this.currentGameStore) return;
        this.currentGameStore = updateCurrentGamePlayer(this.currentGameStore, puuid, patch);
        this.snapshot = currentGameStoreToSnapshot(this.currentGameStore);
        onSnapshot(publishSnapshot(this.snapshot));
      },
    };
  }

  private encounterContext(): EncounterPrefetchContext {
    return {
      getSnapshot: () => this.snapshot,
      getSnapshotKey: () => this.snapshotKey,
      getAbortSignal: () => this.summaryAbort.signal,
      encounterSummaryInFlight: this.encounterSummaryInFlight,
      encounterSummaryCache: this.encounterSummaryCache,
      encounterHistoryReads: this.encounterHistoryReads,
      updateEncounterSummary: (targetPuuid, summary, snapshotKey, onSnapshot) => {
        if (!this.snapshot || this.snapshotKey !== snapshotKey) return;
        const nextStore = this.currentGameStore
          ? updateCurrentGamePlayer(this.currentGameStore, targetPuuid, { encounterInfo: summary })
          : undefined;
        if (!nextStore || nextStore === this.currentGameStore) return;
        // 合并本机 SQLite 遭遇记录与内存战绩摘要中的共同对局，避免空库返回覆盖动态遭遇。
        const merged = mergeInMemoryDynamicEncounters(
          currentGameStoreToSnapshot(nextStore),
          this.currentMode === "simulation" ? this.snapshot.gameId : undefined,
        );
        this.currentGameStore = normalizeCurrentGameStore(merged);
        this.snapshot = merged;
        onSnapshot(publishSnapshot(this.snapshot));
      },
    };
  }

  private summaryContext(): SummaryPrefetchContext {
    return {
      getSnapshot: () => this.snapshot,
      getRefreshId: () => this.refreshId,
      getSnapshotKey: () => this.snapshotKey,
      getSummaryPlatform: () => this.summaryPlatform,
      getSummaryCachePlatform: () => this.summaryCachePlatform,
      getSummaryQueueTag: () => this.summaryQueueTag,
      getSummaryTtlMs: () => this.summaryTtlMs,
      getVisibleMatchCount: (puuid) => {
        const pending = this.pendingPlayerSummaryPatches.get(puuid);
        if (pending && "stats" in pending) return pending.stats?.recent.length ?? 0;
        return this.currentGameStore?.playersByPuuid[puuid]?.stats?.recent.length ?? 0;
      },
      getAbortSignal: () => this.summaryAbort.signal,
      isRetrying: (puuid) => this.retryingPlayers.has(puuid),
      summaryReads: this.summaryReads,
      deepSummaryReads: this.deepSummaryReads,
      fastSummaryReads: this.fastSummaryReads,
      updatePlayerSummary: (puuid, result, onSnapshot) => this.updatePlayerSummary(puuid, result, onSnapshot),
      logStage: (snapshot, startedAt, stage) => this.log(snapshot, startedAt, stage),
    };
  }

  private hydrateSnapshot(
    identity: CurrentGameSnapshot,
    { settings, onSnapshot }: RefreshOptions,
    mode: "live" | "simulation",
    startedAt: number,
  ): CurrentGameSnapshot {
    const previous = this.snapshot;
    if (mode === "live") syncEncounterFlow(identity, previous);
    const analyze = settings.enabled && (mode !== "live" || settings.lobbyPrefetch || identity.phase !== "lobby");
    const incoming = mode === "live" ? retainLoadingRoster(identity, previous) : identity;
    const merged = mergeIdentitySnapshot(incoming, previous);
    const deepMatchCount = settings.matchCount;
    const activeWithQueue = mode === "live" && (merged.queueId ?? 0) > 0
      && (merged.phase === "champ-select" || merged.phase === "game-start" || merged.phase === "in-game");
    // 选人和加载期间，已确认的玩家直接获取完整摘要。历史模拟保留首批优先。
    const fastMatchCount = activeWithQueue ? Math.min(50, deepMatchCount)
      : Math.min(mode === "simulation" ? 10 : FAST_MATCH_COUNT, deepMatchCount);
    // 此路径有意不拉取深度对局详情，仅在打开打野分析
    // 浮层后按需获取。
    const nextSnapshotKey = mode === "live" && this.currentMode === "live" && canContinueLiveSummary(previous, incoming)
      ? this.snapshotKey : `${mode}:${snapshotGameKey(merged)}`;
    this.currentMode = mode;
    this.summaryPlatform = mode === "simulation" ? merged.platformId : undefined;
    this.summaryCachePlatform = merged.platformId ?? merged.region;
    this.summaryTtlMs = settings.cacheTtlMinutes * 60_000;
    this.premadeMatchThreshold = settings.premadeMatchThreshold;
    const queueScope = mode === "simulation" ? "current" : settings.queueScope;
    const queueTag = resolveOngoingQueueTag(merged.queueId, queueScope);
    this.summaryQueueTag = queueTag;
    const nextSummaryConfigKey = `${analyze}:${fastMatchCount}:${deepMatchCount}:${queueScope}:${queueTag ?? "all"}:${merged.queueId ?? "unknown"}`;
    const retainExistingSummaries = this.snapshotKey === nextSnapshotKey
      && this.summaryConfigKey === nextSummaryConfigKey;
    if (!retainExistingSummaries) {
      this.pendingPlayerSummaryPatches.clear();
      this.retryingPlayers.clear();
      this.summaryAbort.abort();
      this.summaryAbort = new AbortController();
      this.refreshId += 1;
      this.summaryConfigKey = nextSummaryConfigKey;
    }
    this.retrySummary = analyze
      ? (puuid) => this.reloadPlayerSummary(puuid, deepMatchCount, merged.queueId, queueScope, onSnapshot)
      : undefined;
    const refreshId = this.refreshId;
    const prepared = !analyze ? {
      snapshot: {
        ...merged,
        teams: merged.teams.map((team) => ({
          ...team,
          players: team.players.map((player) => ({
            ...player,
            stats: undefined,
            summaryLoading: false,
            summaryStatus: "empty" as const,
            summaryError: undefined,
            deepLoading: false,
            deepError: undefined,
          })),
        })),
      },
      missingPuuids: [],
      deepPuuids: [],
    } : prepareSummaryLoadingWithRetention(
      merged,
      fastMatchCount,
      retainExistingSummaries,
      settings.cacheTtlMinutes,
      this.summaryCachePlatform,
      merged.queueId,
      queueScope,
      queueTag,
      deepMatchCount,
    );
    this.currentGameStore = normalizeCurrentGameStore(prepared.snapshot);
    for (const player of snapshotPlayers(prepared.snapshot)) {
      const cached = this.profileCache.get(`${player.platformId ?? merged.platformId ?? "local"}:${player.puuid}`);
      if (cached && cached.expiresAt > Date.now() && this.currentGameStore) {
        this.currentGameStore = updateCurrentGamePlayer(this.currentGameStore, player.puuid, {
          ranked: cached.ranked,
          championMastery: cached.championMastery,
          profileStatus: cached.profileStatus,
        });
      }
      const identityCached = this.identityCache.get(`${player.platformId ?? merged.platformId ?? "local"}:${player.puuid}`);
      if (identityCached && identityCached.expiresAt > Date.now() && this.currentGameStore) {
        this.currentGameStore = updateCurrentGamePlayer(this.currentGameStore, player.puuid, {
          summonerLevel: identityCached.level ?? player.summonerLevel,
          profileIconId: identityCached.icon ?? player.profileIconId,
          privacy: identityCached.privacy === "UNKNOWN" ? player.privacy : identityCached.privacy,
        });
      }
    }
    this.snapshot = this.enrichDerivedRelations(currentGameStoreToSnapshot(this.currentGameStore));
    this.currentGameStore = normalizeCurrentGameStore(this.snapshot);
    this.snapshotKey = nextSnapshotKey;
    onSnapshot(publishSnapshot(this.snapshot));
    this.log(prepared.snapshot, startedAt, "identity");
    const summaryCtx = this.summaryContext();
    const fastSummaryRequest = analyze
      ? prefetchSummaries(summaryCtx, {
        puuids: prepared.missingPuuids,
        matchCount: fastMatchCount,
        queueId: merged.queueId,
        queueScope,
        refreshId,
        snapshotKey: this.snapshotKey,
        startedAt,
        onSnapshot,
        signal: this.summaryAbort.signal,
      })
      : Promise.resolve();

    if (analyze) {
      const profileCtx = this.profileContext();
      void prefetchPlayerIdentities(profileCtx, refreshId, nextSnapshotKey, onSnapshot);
      const profilePrefetchKey = `${refreshId}:${nextSnapshotKey}`;
      if (this.profilePrefetch?.key !== profilePrefetchKey) {
        const promise = prefetchPlayerProfiles(profileCtx, refreshId, nextSnapshotKey, onSnapshot, mode);
        this.profilePrefetch = { key: profilePrefetchKey, promise };
        void promise.catch(() => undefined).finally(() => {
          if (this.profilePrefetch?.promise === promise) this.profilePrefetch = undefined;
        });
      }
    }

    const encounterCtx = this.encounterContext();
    // 本机 SQLite 遭遇记录读取耗时极低且不占用网络通道，与首屏战绩摘要并行查询以即时展示「遇到过」标签；
    // 模拟模式绝不写库、不调 syncEncounterGameflow、也不发起额外好友战绩请求。
    const localEncounterRequest = analyze
      ? prefetchEncounterSummaries(encounterCtx, prepared.snapshot, nextSnapshotKey, onSnapshot).catch(() => undefined)
      : Promise.resolve();

    // 深度大样本与动态好友战绩遭遇回退延后至首屏快速摘要之后，避免与十人首屏争抢 SGP 并发。
    void fastSummaryRequest.catch(() => undefined).then(() => {
      if (!analyze || refreshId !== this.refreshId || nextSnapshotKey !== this.snapshotKey) return;
      if (prepared.deepPuuids.length) {
        scheduleDeepSummaries(summaryCtx, {
          puuids: prepared.deepPuuids,
          matchCount: deepMatchCount,
          queueId: merged.queueId,
          queueScope,
          refreshId,
          snapshotKey: this.snapshotKey,
          onSnapshot,
        });
      }
      return localEncounterRequest;
    }).then(() => {
      if (analyze && mode === "live" && refreshId === this.refreshId && nextSnapshotKey === this.snapshotKey) {
        return prefetchDynamicEncounters(encounterCtx, prepared.snapshot, nextSnapshotKey, deepMatchCount, onSnapshot);
      }
    }).catch(() => undefined);
    return cloneSnapshot(this.snapshot);
  }

  private updatePlayerSummary(
    puuid: string,
    result: PlayerSummaryPatch,
    onSnapshot: SnapshotListener,
  ): void {
    if (!this.snapshot) return;
    const patch: Partial<CurrentGamePlayer> = "deepLoading" in result
      ? { deepLoading: result.deepLoading, deepError: result.deepError }
      : "error" in result
        ? { summaryStatus: result.empty ? "empty" : "error", summaryLoading: false,
          summaryError: result.empty ? undefined : result.error, deepLoading: false, deepError: undefined }
        : "status" in result
          ? { summaryStatus: result.status, summaryLoading: true, summaryError: undefined }
          : { stats: result.stats, summaryRequestedCount: result.requestedCount, summaryStatus: result.stats ? "success" : "empty", summaryLoading: false,
            summaryError: undefined, deepLoading: false, deepError: undefined };
    this.pendingPlayerSummaryPatches.set(puuid, { ...this.pendingPlayerSummaryPatches.get(puuid), ...patch });
    this.summaryFlushListener = onSnapshot;
    if (this.summaryFlushHandle !== undefined) return;
    const flush = () => {
      this.summaryFlushHandle = undefined;
      const listener = this.summaryFlushListener;
      this.summaryFlushListener = undefined;
      if (!this.snapshot || !listener) return;
      const patches = new Map(this.pendingPlayerSummaryPatches);
      this.pendingPlayerSummaryPatches.clear();
      let nextStore = this.currentGameStore;
      for (const [targetPuuid, patch] of patches) {
        if (!nextStore) break;
        nextStore = updateCurrentGamePlayer(nextStore, targetPuuid, patch);
      }
      if (!nextStore || nextStore === this.currentGameStore) return;
      const derived = this.enrichDerivedRelations(currentGameStoreToSnapshot(nextStore));
      this.currentGameStore = normalizeCurrentGameStore(derived);
      this.snapshot = derived;
      listener(publishSnapshot(this.snapshot));
    };
    if (typeof requestAnimationFrame === "function") {
      this.summaryFlushHandle = requestAnimationFrame(flush);
    } else {
      this.summaryFlushHandle = setTimeout(flush, 16) as unknown as number;
    }
  }

  private enrichDerivedRelations(snapshot: CurrentGameSnapshot): CurrentGameSnapshot {
    const withPremades = mergeInferredPremadeGroups(snapshot, this.premadeMatchThreshold);
    return mergeInMemoryDynamicEncounters(
      withPremades,
      this.currentMode === "simulation" ? snapshot.gameId : undefined,
    );
  }

  private log(snapshot: CurrentGameSnapshot, startedAt: number, stage: string): void {
    const playersCount = snapshotPlayers(snapshot).length;
    console.info(
      "[ongoing-prefetch]",
      `stage=${stage}`,
      `phase=${snapshot.phase}`,
      `players count=${playersCount}`,
      `puuid resolved count=${countResolved(snapshot)}`,
      `summary loaded count=${countLoadedSummaries(snapshot)}`,
      "detail loaded count=0",
      `cost=${Math.round(performance.now() - startedAt)}ms`,
    );
  }
}
