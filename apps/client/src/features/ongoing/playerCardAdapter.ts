import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameRecentMatch,
} from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import {
  FALLBACK_LOL_ICON,
  getChampionIcon,
  getLaneIcon,
  getRankMiniIcon,
} from "../../shared/assets/lolAssetResolver";
import {
  lanePositionText,
  resolveCurrentPosition,
} from "./resolveCurrentPosition";
import type {
  PlayerHeaderCompactVM,
  RankDisplayVM,
} from "./playerHeaderCompactVm";

type RankedEntry = NonNullable<CurrentGamePlayer["ranked"]>[number];

export type { PlayerHeaderCompactVM, RankDisplayVM };

const tierLabels: Record<string, string> = {
  IRON: "黑铁",
  BRONZE: "青铜",
  SILVER: "白银",
  GOLD: "黄金",
  PLATINUM: "铂金",
  EMERALD: "翡翠",
  DIAMOND: "钻石",
  MASTER: "大师",
  GRANDMASTER: "宗师",
  CHALLENGER: "王者",
};

function normalizeTagLine(tagLine?: string): string | undefined {
  const normalized = tagLine?.replace(/^#/, "").trim();
  return normalized || undefined;
}

function formatDisplayName(gameName: string, tagLine?: string): string {
  const tag = normalizeTagLine(tagLine);
  return tag ? `${gameName} #${tag}` : gameName;
}

function safeGameName(player: CurrentGamePlayer): string {
  if (!player.gameName || player.gameName === "未知玩家") {
    return player.puuid?.startsWith("unknown-") ? "未知玩家" : player.puuid.slice(0, 8);
  }
  return player.gameName;
}

function rankLabelParts(entry: RankedEntry): { tier: string; division: string; lp: number } {
  const tier = tierLabels[entry.tier.toUpperCase()] ?? entry.tier;
  const division = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(entry.tier.toUpperCase())
    ? ""
    : entry.division;
  const lp = typeof entry.leaguePoints === "number" ? entry.leaguePoints : 0;
  return { tier, division, lp };
}

function buildRankDisplayVM(
  entry: RankedEntry | undefined,
  queueType: RankDisplayVM["queueType"],
): RankDisplayVM | null {
  if (!entry || entry.tier === "NA") return null;
  const tier = entry.tier || "UNRANKED";
  const { tier: tierText, division, lp } = rankLabelParts(entry);
  const shortText = `${tierText}${division ? ` ${division}` : ""} ${lp}`;
  return {
    queueType,
    tier,
    division,
    leaguePoints: lp,
    text: `${shortText}LP`,
    shortText,
    iconUrl: getRankMiniIcon(tier),
    fallbackIconUrl: FALLBACK_LOL_ICON,
  };
}

function averageKda(matches: CurrentGameRecentMatch[]): number | null {
  if (!matches.length) return null;
  const total = matches.reduce((sum, match) =>
    sum + (match.kills + match.assists) / Math.max(1, match.deaths), 0);
  return total / matches.length;
}

function formatKda(value: number | null): string {
  return value === null || Number.isNaN(value) ? "-" : value.toFixed(2);
}

function buildCurrentQueueStats(stats?: CurrentGamePlayerStats): PlayerHeaderCompactVM["currentQueueStats"] {
  if (!stats) return null;
  const matches = stats?.recent ?? [];
  const sampleCount = stats?.games ?? matches.length;
  const wins = stats?.wins ?? matches.filter((match) => match.win).length;
  const losses = stats?.losses ?? Math.max(0, sampleCount - wins);
  const winRate = sampleCount > 0 ? wins / sampleCount : 0;
  return {
    winRate,
    wins,
    losses,
    total: sampleCount,
    winRateText: sampleCount > 0 ? `${Math.round(winRate * 100)}%` : "-",
  };
}

function buildKda(stats?: CurrentGamePlayerStats): PlayerHeaderCompactVM["kda"] {
  if (!stats) return null;
  const matches = stats.recent ?? [];
  const value = typeof stats.averageKda === "number" ? stats.averageKda : averageKda(matches);
  return value === null || Number.isNaN(value)
    ? null
    : { value, text: formatKda(value) };
}

function buildRecentLaneVM(match: CurrentGameRecentMatch, index: number): PlayerHeaderCompactVM["recentLaneIcons"][number] {
  const extra = match as CurrentGameRecentMatch & {
    individualPosition?: string;
    position?: string;
    spellIds?: number[];
  };
  const position = resolveCurrentPosition({
    teamPosition: match.teamPosition,
    individualPosition: extra.individualPosition,
    position: extra.position,
    spells: extra.spellIds,
  });
  return {
    position,
    iconUrl: getLaneIcon(position),
    fallbackIconUrl: FALLBACK_LOL_ICON,
    title: `${index + 1}. ${lanePositionText(position)}`,
  };
}

function recentLaneIcons(stats?: CurrentGamePlayerStats): PlayerHeaderCompactVM["recentLaneIcons"] {
  return (stats?.recent ?? [])
    .map(buildRecentLaneVM)
    .slice(0, 4);
}

export function buildPlayerHeaderCompactVM({
  player,
  championNames,
}: {
  player: CurrentGamePlayer;
  championNames?: ReadonlyMap<number, string>;
}): PlayerHeaderCompactVM {
  const gameName = safeGameName(player);
  const tagLine = normalizeTagLine(player.tagLine);
  const championId = player.championId ?? 0;
  return {
    puuid: player.puuid,
    gameName,
    tagLine,
    displayName: formatDisplayName(gameName, tagLine),
    profileIconId: player.profileIconId,
    championId,
    championName: championName(championId, championNames),
    championIconUrl: getChampionIcon(championId),
    championFallbackIconUrl: FALLBACK_LOL_ICON,
    level: typeof player.summonerLevel === "number" ? player.summonerLevel : undefined,
    soloRank: buildRankDisplayVM(player.ranked?.find((entry) => entry.queue === "RANKED_SOLO_5x5"), "RANKED_SOLO_5x5"),
    flexRank: buildRankDisplayVM(player.ranked?.find((entry) => entry.queue === "RANKED_FLEX_SR"), "RANKED_FLEX_SR"),
    profileStatus: player.profileStatus ?? (player.ranked ? "success" : undefined),
    currentQueueStats: buildCurrentQueueStats(player.stats),
    kda: buildKda(player.stats),
    recentLaneIcons: recentLaneIcons(player.stats),
  };
}
