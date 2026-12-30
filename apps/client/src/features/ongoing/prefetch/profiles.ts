import type { CurrentGamePlayer, CurrentGameSnapshot } from "@leaguerift/game-bridge";
import {
  getPlayerChampionMastery,
  getPlayerRanked,
  getPlayerSummonerIdentity,
} from "../../../bridge";
import type { CurrentGameStore } from "../currentGameStore";
import type { OngoingReadCache } from "../OngoingReadCache";
import { isResolvedPuuid, runPool, snapshotPlayers, type SnapshotListener } from "./snapshotHelpers";

/** 玩家段位与英雄成就缓存项 */
export interface CachedPlayerProfile {
  ranked: CurrentGamePlayer["ranked"];
  championMastery: CurrentGamePlayer["championMastery"];
  profileStatus: CurrentGamePlayer["profileStatus"];
  expiresAt: number;
}

/** 玩家等级、头像与生涯隐私缓存项 */
export interface CachedPlayerIdentity {
  level?: number;
  icon?: number;
  privacy: CurrentGamePlayer["privacy"];
  expiresAt: number;
}

/** 玩家资料与身份预取器访问主服务状态的上下文契约 */
export interface ProfilePrefetchContext {
  getSnapshot(): CurrentGameSnapshot | undefined;
  getStore(): CurrentGameStore | undefined;
  getRefreshId(): number;
  getSnapshotKey(): string;
  profileInFlight: Map<string, Promise<void>>;
  masteryInFlight: Map<string, Promise<void>>;
  profileCache: Map<string, CachedPlayerProfile>;
  profileRetryAfter: Map<string, number>;
  identityCache: Map<string, CachedPlayerIdentity>;
  identityInFlight: Map<string, Promise<void>>;
  identityReads: OngoingReadCache<Awaited<ReturnType<typeof getPlayerSummonerIdentity>>>;
  applyPlayerPatch(puuid: string, patch: Partial<CurrentGamePlayer>, onSnapshot: SnapshotListener): void;
}

/** 并发预取对局内全部玩家的段位信息与英雄成就 */
export async function prefetchPlayerProfiles(
  ctx: ProfilePrefetchContext,
  refreshId: number,
  snapshotKey: string,
  onSnapshot: SnapshotListener,
  mode: "live" | "simulation",
): Promise<void> {
  const players = snapshotPlayers(ctx.getSnapshot()).filter((player) => isResolvedPuuid(player.puuid));
  const unique = [...new Map(players.map((player) => [player.puuid, player])).values()];
  await runPool(unique, 2, async (player) => {
    const key = `${player.platformId ?? ctx.getSnapshot()?.platformId ?? "local"}:${player.puuid}`;
    const cached = ctx.profileCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return;
    if ((ctx.profileRetryAfter.get(key) ?? 0) > Date.now()) return;
    if (ctx.profileInFlight.has(key)) return;
    const active = () =>
      refreshId === ctx.getRefreshId()
      && snapshotKey === ctx.getSnapshotKey()
      && Boolean(ctx.getStore()?.playersByPuuid[player.puuid]);
    if (!active()) return;
    ctx.applyPlayerPatch(player.puuid, { profileStatus: "loading" }, onSnapshot);
    const publishProfilePatch = (patch: Pick<CurrentGamePlayer, "ranked" | "championMastery" | "profileStatus">) => {
      if (!active()) return;
      ctx.applyPlayerPatch(player.puuid, patch, onSnapshot);
    };
    const rankedRequest = getPlayerRanked(player.puuid, player.platformId ?? ctx.getSnapshot()?.platformId).then((ranked) => {
      const cachedProfile = ctx.profileCache.get(key);
      if (!active()) return;
      ctx.profileCache.set(key, {
        ranked,
        championMastery: cachedProfile?.championMastery,
        profileStatus: "success",
        expiresAt: Date.now() + 5 * 60_000,
      });
      publishProfilePatch({ ranked, profileStatus: "success" });
    }).catch(() => {
      if (!active()) return;
      ctx.profileRetryAfter.set(key, Date.now() + 30_000);
      publishProfilePatch({ ranked: [], profileStatus: "error" });
    });
    if (mode === "live" && !ctx.masteryInFlight.has(key)) {
      const masteryRequest = getPlayerChampionMastery(player.puuid).then((entries) => {
        if (!active()) return;
        const championMastery = entries;
        const cachedProfile = ctx.profileCache.get(key);
        if (cachedProfile) ctx.profileCache.set(key, { ...cachedProfile, championMastery });
        publishProfilePatch({ championMastery });
      }).catch(() => undefined).finally(() => {
        if (ctx.masteryInFlight.get(key) === masteryRequest) ctx.masteryInFlight.delete(key);
      });
      ctx.masteryInFlight.set(key, masteryRequest);
    }
    const request = rankedRequest.finally(() => {
      if (ctx.profileInFlight.get(key) === request) ctx.profileInFlight.delete(key);
    });
    ctx.profileInFlight.set(key, request);
    await request;
  });
}

/** 并发预取对局内玩家的等级、头像与生涯公开隐私状态 */
export async function prefetchPlayerIdentities(
  ctx: ProfilePrefetchContext,
  refreshId: number,
  snapshotKey: string,
  onSnapshot: SnapshotListener,
): Promise<void> {
  const players = [...new Map(snapshotPlayers(ctx.getSnapshot())
    .filter((player) => isResolvedPuuid(player.puuid))
    .map((player) => [player.puuid, player])).values()];
  await runPool(players, 2, async (player) => {
    if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
    const platformId = player.platformId ?? ctx.getSnapshot()?.platformId;
    const key = `${platformId ?? "local"}:${player.puuid}`;
    if ((ctx.identityCache.get(key)?.expiresAt ?? 0) > Date.now()) return;
    let request = ctx.identityInFlight.get(key);
    if (!request) {
      request = ctx.identityReads.read(key, 5 * 60_000, () => {
        if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) {
          throw new DOMException("Stale game read", "AbortError");
        }
        return getPlayerSummonerIdentity(player.puuid, platformId);
      }).then((identity) => {
        if (!identity || refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
        const cached: CachedPlayerIdentity = {
          level: identity.summonerLevel,
          icon: identity.profileIconId,
          privacy: identity.privacy,
          expiresAt: Date.now() + 5 * 60_000,
        };
        ctx.identityCache.set(key, cached);
        applyIdentityIfChanged(ctx, refreshId, snapshotKey, player.puuid, cached, onSnapshot);
      }).catch(() => undefined).finally(() => {
        if (ctx.identityInFlight.get(key) === request) ctx.identityInFlight.delete(key);
      });
      ctx.identityInFlight.set(key, request);
    }
    await request;
    const cached = ctx.identityCache.get(key);
    if (cached) {
      applyIdentityIfChanged(ctx, refreshId, snapshotKey, player.puuid, cached, onSnapshot);
    }
  });
}

function applyIdentityIfChanged(
  ctx: ProfilePrefetchContext,
  refreshId: number,
  snapshotKey: string,
  puuid: string,
  cached: CachedPlayerIdentity,
  onSnapshot: SnapshotListener,
): void {
  if (refreshId !== ctx.getRefreshId() || snapshotKey !== ctx.getSnapshotKey()) return;
  const current = ctx.getStore()?.playersByPuuid[puuid];
  if (!current) return;
  const changed = (cached.level !== undefined && current.summonerLevel !== cached.level)
    || (cached.icon !== undefined && current.profileIconId !== cached.icon)
    || (cached.privacy !== "UNKNOWN" && current.privacy !== cached.privacy);
  if (!changed) return;
  ctx.applyPlayerPatch(puuid, {
    summonerLevel: cached.level ?? current.summonerLevel,
    profileIconId: cached.icon ?? current.profileIconId,
    privacy: cached.privacy === "UNKNOWN" ? current.privacy : cached.privacy,
  }, onSnapshot);
}
