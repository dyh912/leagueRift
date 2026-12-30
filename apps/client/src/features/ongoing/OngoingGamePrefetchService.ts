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
  getPlayerSummonerIdentity,
} from "../../bridge";
import { FAST_MATCH_COUNT } from "./ongoingSettings";
import {
  currentGameStoreToSnapshot,
  normalizeCurrentGameStore,
  updateCurrentGamePlayer,
  type CurrentGameStore,
} from "./currentGameStore";
import {
  cloneSnapshot,
  countLoadedSummaries,
  countResolved,
  mergeIdentitySnapshot,
  ongoingRefreshIntervalMs,
  prepareSummaryLoadingWithRetention,
  publishSnapshot,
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

export { ongoingRefreshIntervalMs };

/** 实时与模拟对局十人战绩摘要、资料与遭遇记录的分级预取编排服务 */
export class OngoingGamePrefetchService {
  private snapshot?: CurrentGameSnapshot;
  private currentGameStore?: CurrentGameStore;
  private summaryPlatform?: string;
  private summaryCachePlatform?: string;
  private snapshotKey = "";
  private summaryConfigKey = "";
  private refreshId = 0;
  private summaryAbort = new AbortController();
  private identityRequestId = 0;
  private summaryReads = new OngoingReadCache<CurrentGamePlayerStats>();
  private deepSummaryReads = new OngoingReadCache<void>();
  private fastSummaryReads = new OngoingReadCache<PlayerSummaryResult[]>();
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
  private pendingPlayerSummaryPatches = new Map<string, PlayerSummaryPatch>();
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
    const identity = await getCurrentGameIdentitySnapshot();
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
        this.currentGameStore = nextStore;
        this.snapshot = currentGameStoreToSnapshot(nextStore);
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
      getSummaryTtlMs: () => this.summaryTtlMs,
      getAbortSignal: () => this.summaryAbort.signal,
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
    const merged = mergeIdentitySnapshot(identity, previous);
    const fastMatchCount = Math.min(mode === "simulation" ? 50 : FAST_MATCH_COUNT, settings.matchCount);
    const deepMatchCount = settings.matchCount;
    // 此路径有意不拉取深度对局详情，仅在打开打野分析
    // 浮层后按需获取。
    const nextSnapshotKey = `${mode}:${snapshotGameKey(merged)}`;
    this.summaryPlatform = mode === "simulation" ? merged.platformId : undefined;
    this.summaryCachePlatform = merged.platformId ?? merged.region;
    this.summaryTtlMs = settings.cacheTtlMinutes * 60_000;
    const queueScope = mode === "simulation" ? "current" : settings.queueScope;
    const nextSummaryConfigKey = `${analyze}:${fastMatchCount}:${deepMatchCount}:${queueScope}:${merged.queueId ?? "unknown"}`;
    const retainExistingSummaries = this.snapshotKey === nextSnapshotKey
      && this.summaryConfigKey === nextSummaryConfigKey;
    if (!retainExistingSummaries) {
      this.summaryAbort.abort();
      this.summaryAbort = new AbortController();
      this.refreshId += 1;
      this.summaryConfigKey = nextSummaryConfigKey;
    }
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
          })),
        })),
      },
      missingPuuids: [],
    } : prepareSummaryLoadingWithRetention(
      merged,
      fastMatchCount,
      retainExistingSummaries,
      settings.cacheTtlMinutes,
      this.summaryCachePlatform,
      merged.queueId,
      queueScope,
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
    this.snapshot = currentGameStoreToSnapshot(this.currentGameStore);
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

    // 遭遇记录属于辅助信息，不得在首屏与十人核心战绩
    // 摘要请求争抢并发资源。
    const encounterCtx = this.encounterContext();
    void fastSummaryRequest.catch(() => undefined).then(() => {
      if (!analyze || refreshId !== this.refreshId || nextSnapshotKey !== this.snapshotKey) return;
      if (analyze && deepMatchCount > fastMatchCount) {
        scheduleDeepSummaries(summaryCtx, {
          puuids: snapshotPlayers(this.snapshot)
            .map((player) => player.puuid)
            .filter((puuid) => puuid && !puuid.startsWith("unknown-")),
          matchCount: deepMatchCount,
          queueId: merged.queueId,
          queueScope,
          refreshId,
          snapshotKey: this.snapshotKey,
          onSnapshot,
        });
      }
      if (mode === "live") {
        return prefetchEncounterSummaries(encounterCtx, prepared.snapshot, nextSnapshotKey, onSnapshot);
      }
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
    this.pendingPlayerSummaryPatches.set(puuid, result);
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
        const playerPatch: Partial<CurrentGamePlayer> = "error" in patch
          ? {
            summaryStatus: patch.empty ? "empty" : "error",
            summaryLoading: false,
            summaryError: patch.empty ? undefined : patch.error,
          }
          : "status" in patch
            ? { summaryStatus: patch.status, summaryLoading: true, summaryError: undefined }
            : patch.stats
              ? { stats: patch.stats, summaryStatus: "success", summaryLoading: false, summaryError: undefined }
              : { summaryStatus: "empty", summaryLoading: false, summaryError: undefined };
        nextStore = updateCurrentGamePlayer(nextStore, targetPuuid, playerPatch);
      }
      if (!nextStore || nextStore === this.currentGameStore) return;
      this.currentGameStore = nextStore;
      this.snapshot = currentGameStoreToSnapshot(nextStore);
      listener(publishSnapshot(this.snapshot));
    };
    if (typeof requestAnimationFrame === "function") {
      this.summaryFlushHandle = requestAnimationFrame(flush);
    } else {
      this.summaryFlushHandle = setTimeout(flush, 16) as unknown as number;
    }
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
