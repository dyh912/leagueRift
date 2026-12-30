import { invoke } from "@tauri-apps/api/core";
import {
  normalizeCareerPrivacy,
  webGameBridge,
  type ChampionMasteryEntry,
  type FriendRankingEntry,
  type FriendRankings,
  type HeroRankingDiagnostics,
  type HeroRankingResult,
  type MatchRosterPlayer,
  type PlayerAssetSummaryResult,
  type WeGameSessionStatus,
} from "@leaguerift/game-bridge";
import type { RequestPriority } from "../request-scheduler";
import { isTauri, schedule } from "./runtime";

/** 拉取本机好友段位排行榜快照 */
export async function getFriendRankings(): Promise<FriendRankings> {
  return schedule("friend-rankings", () => {
    if (!isTauri) {
      return webGameBridge.getFriendRankings();
    }
    return invoke<FriendRankings>("get_friend_rankings");
  }, "interactive", { timeoutMs: 12_000, retries: 1 });
}

/** 查询指定召唤师的标准化个人档案 */
export async function getPlayerProfile(
  player: Pick<MatchRosterPlayer, "puuid" | "gameName" | "tagLine" | "profileIconId" | "platformId" | "region">,
  priority: RequestPriority = "normal",
): Promise<FriendRankingEntry> {
  return schedule(`player-profile:${player.platformId ?? "unknown"}:${player.puuid}`, () => {
    if (!isTauri) {
      return webGameBridge.getPlayerProfile(player).then(normalizePlayerProfile);
    }
    return invoke<FriendRankingEntry>("get_player_profile", {
      puuid: player.puuid,
      gameName: player.gameName,
      tagLine: player.tagLine,
      profileIconId: player.profileIconId,
      platformId: player.platformId,
    }).then(normalizePlayerProfile);
  }, priority);
}

/** 查询指定召唤师的排位段位信息 */
export async function getPlayerRanked(puuid: string, platformId?: string): Promise<FriendRankingEntry["ranked"]> {
  return schedule(`player-ranked:${platformId ?? "unknown"}:${puuid}`, () => {
    if (!isTauri) {
      return webGameBridge.getPlayerProfile({ puuid, gameName: puuid, platformId }).then((profile) => profile.ranked);
    }
    return invoke<FriendRankingEntry["ranked"]>("get_player_ranked", { puuid, platformId });
  }, "high", { timeoutMs: 12_000 });
}

/** 查询指定召唤师的等级、头像与生涯隐私信息 */
export async function getPlayerSummonerIdentity(
  puuid: string,
  platformId?: string,
): Promise<Pick<FriendRankingEntry, "summonerLevel" | "profileIconId" | "privacy" | "privacySource">> {
  return schedule(`player-summoner-identity:${platformId ?? "local"}:${puuid}`, () => {
    if (!isTauri) {
      return webGameBridge.getPlayerProfile({ puuid, gameName: puuid, platformId })
        .then((profile) => ({
          summonerLevel: profile.summonerLevel,
          profileIconId: profile.profileIconId,
          privacy: profile.privacy,
          privacySource: profile.privacySource,
        }));
    }
    return invoke<Pick<FriendRankingEntry, "summonerLevel" | "profileIconId" | "privacy" | "privacySource">>(
      "get_player_summoner_identity",
      { puuid, platformId },
    );
  }, "high", { timeoutMs: 12_000 });
}

/** 查询玩家 SGP Challenges 藏品数量摘要 */
export async function getPlayerAssetSummary(
  puuid: string,
  sgpServerId: string,
  forceRefresh = false,
): Promise<PlayerAssetSummaryResult> {
  return schedule(`player-assets:${sgpServerId}:${puuid}:${forceRefresh ? "refresh" : "cached"}`, () => {
    if (!isTauri) return webGameBridge.getPlayerAssetSummary(puuid, sgpServerId, forceRefresh);
    return invoke<PlayerAssetSummaryResult>("get_player_asset_summary", {
      puuid,
      sgpServerId,
      forceRefresh,
    });
  }, "low");
}

/** 查询玩家英雄成就列表 */
export async function getPlayerChampionMastery(puuid: string): Promise<ChampionMasteryEntry[]> {
  return schedule(`player-champion-mastery:${puuid}`, () => {
    if (!isTauri) {
      return webGameBridge.getPlayerChampionMastery(puuid);
    }
    return invoke<ChampionMasteryEntry[]>("get_player_champion_mastery", { puuid });
  }, "low", { timeoutMs: 12_000 });
}

/** 查询单个英雄的 WeGame 熟练度排行结果 */
export async function getHeroRanking(input: {
  gameName: string;
  tagLine?: string;
  championId: number;
  region?: string;
  platformId?: string;
}): Promise<HeroRankingResult> {
  return schedule(`hero-ranking:${JSON.stringify([input.platformId ?? input.region, input.gameName, input.tagLine, input.championId])}`, () => {
    if (!isTauri) return webGameBridge.getHeroRanking(input);
    return invoke<HeroRankingResult>("get_hero_ranking", {
      gameName: input.gameName,
      tagLine: input.tagLine,
      championId: input.championId,
      region: input.region,
      platformId: input.platformId,
    });
  }, "low");
}

/** 读取本机 WeGame 会话就绪状态 */
export async function getWeGameSessionStatus(): Promise<WeGameSessionStatus> {
  return isTauri ? invoke<WeGameSessionStatus>("get_wegame_session_status") : webGameBridge.getWeGameSessionStatus();
}

/** 读取英雄熟练度排行本地缓存诊断信息 */
export async function getHeroRankingDiagnostics(): Promise<HeroRankingDiagnostics> {
  return isTauri ? invoke<HeroRankingDiagnostics>("get_hero_ranking_diagnostics") : webGameBridge.getHeroRankingDiagnostics();
}

/** 分批查询多名候选英雄的熟练度排行，支持命中即停 */
export async function getHeroRankings(input: {
  gameName: string;
  tagLine?: string;
  championIds: readonly number[];
  region?: string;
  platformId?: string;
  stopOnFirst?: boolean;
}): Promise<HeroRankingResult[]> {
  const championIds = [...new Set(input.championIds)]
    .filter((championId) => Number.isInteger(championId) && championId > 0)
    .slice(0, 12);
  const results: HeroRankingResult[] = [];
  const batchSize = input.stopOnFirst ? 1 : 2;
  for (let index = 0; index < championIds.length; index += batchSize) {
    const batch = championIds.slice(index, index + batchSize);
    const batchResults = await Promise.all(batch.map(async (championId) => {
      try {
        return await getHeroRanking({
          gameName: input.gameName,
          tagLine: input.tagLine,
          championId,
          region: input.region,
          platformId: input.platformId,
        });
      } catch {
        return {
          status: "unavailable",
          source: "wegame",
          championId,
          region: input.region,
          placements: [],
          reason: "upstream",
        } satisfies HeroRankingResult;
      }
    }));
    results.push(...batchResults);
    if (batchResults.some((result) => result.reason || (input.stopOnFirst && result.status === "available"))) break;
  }
  return results;
}

/** 按召唤师名称或 Riot ID 检索目标玩家档案 */
export async function searchPlayerProfile(
  query: string,
  region?: string,
): Promise<FriendRankingEntry> {
  return schedule(`player-search:${region ?? ""}:${query}`, () => {
    if (!isTauri) {
      return webGameBridge.searchPlayerProfile(query, region).then(normalizePlayerProfile);
    }
    return invoke<FriendRankingEntry>("search_player_profile", {
      query,
      region,
    }).then(normalizePlayerProfile);
  }, "interactive", { timeoutMs: 12_000, retries: 1 });
}

function normalizePlayerProfile(profile: FriendRankingEntry): FriendRankingEntry {
  return {
    ...profile,
    privacy: normalizeCareerPrivacy(profile.privacy),
    privacySource: profile.privacySource === "lcu" || profile.privacySource === "sgp"
      ? profile.privacySource
      : null,
  };
}
