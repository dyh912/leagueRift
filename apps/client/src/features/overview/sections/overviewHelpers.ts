import type { RecentMatch } from "@leaguerift/game-bridge";
import { championName, matchDate, positionName } from "../../../game-data";

// 概览页英雄徽章、位置表现、成长成就与对局时间格式化纯函数。
export function buildChampionBadges(
  matches: RecentMatch[],
  championNames?: ReadonlyMap<number, string>,
) {
  const grouped = new Map<number, {
    championId: number;
    games: number;
    wins: number;
    kills: number;
    deaths: number;
    assists: number;
  }>();
  for (const match of matches) {
    const current = grouped.get(match.championId) ?? {
      championId: match.championId,
      games: 0,
      wins: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
    };
    current.games += 1;
    current.wins += match.win ? 1 : 0;
    current.kills += match.kills;
    current.deaths += match.deaths;
    current.assists += match.assists;
    grouped.set(match.championId, current);
  }
  return [...grouped.values()]
    .map((entry) => {
      const winRate = Math.round((entry.wins / Math.max(1, entry.games)) * 100);
      const kda = (entry.kills + entry.assists) / Math.max(1, entry.deaths);
      const tier = championTier(entry.games, winRate, kda);
      return {
        ...entry,
        name: championName(entry.championId, championNames),
        winRate,
        kda,
        tier: tier.label,
        tierClass: tier.className,
      };
    })
    .sort((left, right) => right.games - left.games || right.winRate - left.winRate || right.kda - left.kda);
}

function championTier(games: number, winRate: number, kda: number): { label: string; className: string } {
  if (games >= 8 && winRate >= 60) return { label: "传奇", className: "legendary" };
  if (games >= 5 || kda >= 4.5) return { label: "史诗", className: "epic" };
  if (games >= 3 || winRate >= 55) return { label: "稀有", className: "rare" };
  return { label: "普通", className: "common" };
}

export function buildRoleSummaries(matches: RecentMatch[]) {
  const grouped = new Map<string, { key: string; games: number; wins: number }>();
  for (const match of matches) {
    const key = match.teamPosition || "FILL";
    const current = grouped.get(key) ?? { key, games: 0, wins: 0 };
    current.games += 1;
    current.wins += match.win ? 1 : 0;
    grouped.set(key, current);
  }
  return [...grouped.values()]
    .sort((left, right) => right.games - left.games)
    .slice(0, 5)
    .map((entry) => ({
      key: entry.key,
      name: positionName(entry.key) || "补位",
      record: `${entry.wins}W/${entry.games - entry.wins}L`,
      winRate: Math.round((entry.wins / Math.max(1, entry.games)) * 100),
    }));
}

export function buildAchievements({
  matches,
  championCount,
  tournamentCount,
  soloGames,
  includeCloud = true,
}: {
  matches: RecentMatch[];
  championCount: number;
  tournamentCount: number;
  soloGames: number;
  includeCloud?: boolean;
}) {
  const topRoleGames = buildRoleSummaries(matches)[0]?.record.match(/^(\d+)W\/(\d+)L$/);
  const topRoleTotal = topRoleGames ? Number(topRoleGames[1]) + Number(topRoleGames[2]) : 0;
  const longestWinStreak = longestStreak(matches, true);
  return [
    {
      icon: "Ⅰ",
      title: "主位置历练",
      description: "完成 100 场主位置对局",
      value: `${Math.min(topRoleTotal, 100)}/100`,
      progress: progress(topRoleTotal, 100),
      done: topRoleTotal >= 100,
    },
    {
      icon: "Ⅱ",
      title: "连胜大师",
      description: "近期达成 10 连胜",
      value: `${Math.min(longestWinStreak, 10)}/10`,
      progress: progress(longestWinStreak, 10),
      done: longestWinStreak >= 10,
    },
    {
      icon: "Ⅲ",
      title: "全能召唤师",
      description: "点亮 30 个英雄徽章",
      value: `${Math.min(championCount, 30)}/30`,
      progress: progress(championCount, 30),
      done: championCount >= 30,
    },
    {
      icon: "Ⅳ",
      title: "Solo 王者",
      description: "单双排累计 100 场",
      value: `${Math.min(soloGames, 100)}/100`,
      progress: progress(soloGames, 100),
      done: soloGames >= 100,
    },
    ...(includeCloud ? [{
      icon: "Ⅴ",
      title: "团队指挥官",
      description: "加入赛事生态",
      value: `${Math.min(tournamentCount, 5)}/5`,
      progress: progress(tournamentCount, 5),
      done: tournamentCount >= 5,
    }] : []),
  ];
}

function longestStreak(matches: RecentMatch[], target: boolean): number {
  let best = 0;
  let current = 0;
  for (const match of matches) {
    current = match.win === target ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return best;
}

function progress(value: number, total: number): number {
  return Math.max(0, Math.min(100, Math.round((value / total) * 100)));
}

export function formatRecentMatchDate(value: number): string {
  return matchDate(value).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeMatchTime(value: number): string {
  const diffMs = Math.max(0, Date.now() - matchDate(value).getTime());
  const minutes = Math.max(1, Math.round(diffMs / 60_000));
  if (minutes < 60) return `${minutes}分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}小时前`;
  return `${Math.round(hours / 24)}天前`;
}

export function formatMatchDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}分${remainder}秒`;
}

export function csPerMinute(match: RecentMatch): string {
  return (match.creepScore / Math.max(1, match.durationSeconds / 60)).toFixed(1);
}

export function championLevel(match: RecentMatch): number {
  if (match.championLevel) return match.championLevel;
  return Math.max(1, Math.min(18, Math.round(5 + match.durationSeconds / 95)));
}

export function rosterChampionIds(match: RecentMatch, side: "ally" | "enemy"): number[] {
  const roster = side === "ally" ? match.allyRoster : match.enemyRoster;
  const fallback = side === "ally" ? match.allyChampionIds : match.enemyChampionIds;
  return roster.length
    ? roster.map((player) => player.championId).filter(Boolean).slice(0, 5)
    : fallback.filter(Boolean).slice(0, 5);
}
