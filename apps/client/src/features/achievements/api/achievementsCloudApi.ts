import type {
  AchievementLeaderboardEntry,
  AchievementLoadout,
  AchievementLocalSyncPayload,
  CloudAchievementSummary,
  PublicAchievementProfile,
} from "@leaguerift/domain/achievements";

/** 免费版纯本地空桩：不发起任何云端成就网络请求 */
export async function fetchCloudAchievementSummary(
  _signal?: AbortSignal,
): Promise<CloudAchievementSummary | null> {
  return null;
}

export async function syncCloudAchievementMetrics(
  _payload: AchievementLocalSyncPayload,
): Promise<CloudAchievementSummary | null> {
  return null;
}

export async function saveCloudAchievementEquip(
  _loadout: Partial<AchievementLoadout>,
): Promise<CloudAchievementSummary | null> {
  return null;
}

export async function fetchPublicAchievementProfiles(
  _userIds: string[],
): Promise<Record<string, PublicAchievementProfile>> {
  return {};
}

export async function fetchAchievementLeaderboard(
  _options?: { onlyKing?: boolean; tier?: string; limit?: number; signal?: AbortSignal },
): Promise<AchievementLeaderboardEntry[]> {
  return [];
}
