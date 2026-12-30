import type { CareerPrivacyState, FriendRankingEntry } from "@leaguerift/game-bridge";
import { normalizeCareerPrivacy } from "@leaguerift/game-bridge";
import { getPlayerProfile } from "../../bridge";

export const careerPrivacyTtlMs = 5 * 60 * 1000;

type CachedCareerProfile = {
  profile: FriendRankingEntry;
  fetchedAt: number;
};

const cache = new Map<string, CachedCareerProfile>();
const inFlight = new Map<string, Promise<{ profile: FriendRankingEntry; state: CareerPrivacyState }>>();

function profileKey(profile: Pick<FriendRankingEntry, "id" | "platformId" | "region">): string {
  return `${profile.platformId ?? profile.region ?? "local"}:${profile.id}`.toLowerCase();
}

export function careerPrivacyStateFromProfile(profile?: Pick<FriendRankingEntry, "privacy" | "privacySource">): CareerPrivacyState {
  return {
    status: normalizeCareerPrivacy(profile?.privacy),
    loading: false,
    source: profile?.privacySource === "lcu" || profile?.privacySource === "sgp" ? profile.privacySource : null,
    error: null,
    fetchedAt: profile ? Date.now() : null,
  };
}

export function invalidateCareerPrivacyCache(regionOrPlatform?: string): void {
  if (!regionOrPlatform) {
    cache.clear();
    return;
  }
  const prefix = `${regionOrPlatform}:`.toLowerCase();
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export async function loadCareerProfile(
  profile: FriendRankingEntry,
  { forceRefresh = false }: { forceRefresh?: boolean } = {},
): Promise<{ profile: FriendRankingEntry; state: CareerPrivacyState }> {
  const key = profileKey(profile);
  const cached = cache.get(key);
  const now = Date.now();
  if (!forceRefresh && cached && now - cached.fetchedAt < careerPrivacyTtlMs) {
    return { profile: cached.profile, state: { ...careerPrivacyStateFromProfile(cached.profile), fetchedAt: cached.fetchedAt } };
  }
  if (!forceRefresh) {
    const pending = inFlight.get(key);
    if (pending) return pending;
  }

  const request = getPlayerProfile({
    puuid: profile.id,
    gameName: profile.gameName,
    tagLine: profile.tagLine,
    profileIconId: profile.profileIconId,
    platformId: profile.platformId,
    region: profile.region,
  }).then((loaded) => {
    const loadedPrivacy = normalizeCareerPrivacy(loaded.privacy);
    const preserveKnownPrivacy = loadedPrivacy === "UNKNOWN" && normalizeCareerPrivacy(profile.privacy) !== "UNKNOWN";
    const merged: FriendRankingEntry = {
      ...profile,
      ...loaded,
      // 当来源资料来自跨大区 SGP 查询结果时保留其原始大区：
      // get_player_profile 基于当前本机英雄联盟客户端执行，
      // 因此绝不能允许它静默改写该资料的大区归属。
      platformId: profile.platformId ?? loaded.platformId,
      region: profile.region ?? loaded.region,
      privacy: preserveKnownPrivacy
        ? normalizeCareerPrivacy(profile.privacy)
        : loadedPrivacy,
      privacySource: preserveKnownPrivacy
        ? profile.privacySource ?? null
        : loaded.privacySource ?? profile.privacySource ?? null,
    };
    const fetchedAt = Date.now();
    const cachedProfile = { profile: merged, fetchedAt };
    // 同时保持原始缓存键与补全后的平台缓存键处于热态：
    // 轻量名册资料通常只有大区标识，而 LCU 响应还会补充 platformId。
    // 双键写入可避免重复拉取。
    cache.set(key, cachedProfile);
    cache.set(profileKey(merged), cachedProfile);
    return { profile: merged, state: { ...careerPrivacyStateFromProfile(merged), fetchedAt } };
  });
  if (!forceRefresh) inFlight.set(key, request);
  try {
    return await request;
  } finally {
    if (inFlight.get(key) === request) inFlight.delete(key);
  }
}
