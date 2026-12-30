import type {
  FriendRankingEntry,
  MatchCoreDetail,
  MatchDetail,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  championName,
  hasPositiveAugmentIds,
  kdaRatio,
  matchDate,
  positionName,
  queueCategory,
  queueRanked,
  rankedTierName,
} from "../../../game-data";
import type { DetailParticipant } from "../jungleRoleResolver";
import { percentageValue, shouldShowCreepScoreContext } from "../matchDisplayRules";
import type { MatchHistoryFilterState } from "../MatchFilterPopover";
import { matchHistoryTimeRangeCutoffMs, matchTimeMs } from "../matchHistoryLoadPolicy";
import type { MatchMode, QuickSummoner } from "./typesAndConstants";

// 模式识别、筛选过滤、总览统计与玩家搜索纯辅助函数。
export function isHextechAramMatch(match: RecentMatch): boolean {
  return match.queueId === 2400 || ((match.mapId === 12 || normalizedGameMode(match) === "ARAM") && hasPositiveAugmentIds(match.augmentIds));
}

export function matchQueueCategory(match: RecentMatch) {
  return queueCategory(match);
}

export function normalizedGameMode(match: RecentMatch): string {
  return match.gameMode.toUpperCase();
}

export function isPracticeMatch(match: RecentMatch): boolean {
  return matchQueueCategory(match) === "practice" || match.queueId === 3140 || normalizedGameMode(match) === "PRACTICETOOL";
}

export function isArenaMatch(match: RecentMatch): boolean {
  return matchQueueCategory(match) === "arena" || [1700, 1710].includes(match.queueId) || match.mapId === 30 || normalizedGameMode(match) === "CHERRY";
}

export function isUrfMatch(match: RecentMatch): boolean {
  return [900, 1010, 1900].includes(match.queueId) || ["URF", "ARURF"].includes(normalizedGameMode(match));
}

export function isOneForAllMatch(match: RecentMatch): boolean {
  return match.queueId === 1020 || normalizedGameMode(match) === "ONEFORALL";
}

export function isUltimateSpellbookMatch(match: RecentMatch): boolean {
  return match.queueId === 1400 || normalizedGameMode(match) === "ULTBOOK";
}

export function isNexusBlitzMatch(match: RecentMatch): boolean {
  return match.queueId === 1300 || match.mapId === 21 || normalizedGameMode(match) === "NEXUSBLITZ";
}

export function isSwarmMatch(match: RecentMatch): boolean {
  return [1810, 1820, 1830, 1840].includes(match.queueId) || normalizedGameMode(match) === "STRAWBERRY";
}

export function isCustomMatch(match: RecentMatch): boolean {
  return matchQueueCategory(match) === "custom"
    || [0, 3100, 3110, 3120, 3130, 3200].includes(match.queueId)
    || normalizedGameMode(match) === "CUSTOM";
}

export function isBotMatch(match: RecentMatch): boolean {
  return matchQueueCategory(match) === "bot" || [830, 840, 850].includes(match.queueId);
}

export function isRemakeLikeMatch(match: RecentMatch): boolean {
  return match.durationSeconds > 0 && match.durationSeconds <= 360;
}

export function isKnownMode(match: RecentMatch): boolean {
  return [
    "solo",
    "flex",
    "normal",
    "aram",
    "hextech-aram",
    "arena",
    "urf",
    "one-for-all",
    "ultimate-spellbook",
    "nexus-blitz",
    "swarm",
    "bot",
    "custom",
    "practice",
  ].some((mode) => matchBelongsToMode(match, mode as MatchMode));
}

export function matchBelongsToMode(match: RecentMatch, mode: MatchMode): boolean {
  if (mode === "all") return true;
  if (mode === "category:ranked") return queueRanked(match);
  if (mode === "category:normal") {
    return matchQueueCategory(match) === "normal" || [400, 430].includes(match.queueId);
  }
  if (mode.startsWith("queue:")) {
    return match.queueId === Number(mode.slice("queue:".length));
  }
  switch (mode) {
    case "solo":
      return match.queueId === 420;
    case "flex":
      return match.queueId === 440;
    case "ranked":
      return queueRanked(match);
    case "normal":
      return matchQueueCategory(match) === "normal" || [400, 430].includes(match.queueId);
    case "aram":
      return (matchQueueCategory(match) === "aram" || match.queueId === 450) && !isHextechAramMatch(match);
    case "hextech-aram":
      return isHextechAramMatch(match);
    case "arena":
      return isArenaMatch(match);
    case "urf":
      return isUrfMatch(match);
    case "one-for-all":
      return isOneForAllMatch(match);
    case "ultimate-spellbook":
      return isUltimateSpellbookMatch(match);
    case "nexus-blitz":
      return isNexusBlitzMatch(match);
    case "swarm":
      return isSwarmMatch(match);
    case "bot":
      return isBotMatch(match);
    case "custom":
      return isCustomMatch(match);
    case "practice":
      return isPracticeMatch(match);
    case "other":
      return !isKnownMode(match);
  }
  return false;
}

export function normalizePosition(position: string): string {
  switch (position.toUpperCase()) {
    case "MID":
      return "MIDDLE";
    case "BOT":
    case "DUO_CARRY":
      return "BOTTOM";
    case "SUPPORT":
    case "DUO_SUPPORT":
      return "UTILITY";
    default:
      return position.toUpperCase();
  }
}

export function filterActiveCount(filters: MatchHistoryFilterState): number {
  return [
    Boolean(filters.championId),
    filters.positions.length > 0,
    filters.win !== "all",
    filters.timeRange !== "all",
    Boolean(filters.participantQuery.trim()),
    Boolean(filters.minKda || filters.maxKda),
    filters.premadeOnly,
    filters.showPractice,
    filters.showRemakes,
  ].filter(Boolean).length;
}

export function hasPremadeRoster(match: RecentMatch): boolean {
  const candidate = match as RecentMatch & {
    premadeOnly?: boolean;
    premade?: boolean;
    premadeGroupId?: string;
  };
  return Boolean(candidate.premadeOnly || candidate.premade || candidate.premadeGroupId);
}

export function participantText(player: MatchRosterPlayer): string {
  return `${player.gameName} ${player.tagLine ?? ""} ${player.puuid}`.toLowerCase();
}

export function matchIncludesParticipant(match: RecentMatch, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return [...(match.allyRoster ?? []), ...(match.enemyRoster ?? [])]
    .some((player) => participantText(player).includes(normalized));
}

export function matchPassesFilters(match: RecentMatch, filters: MatchHistoryFilterState): boolean {
  if (!filters.showPractice && isPracticeMatch(match)) return false;
  if (!filters.showRemakes && isRemakeLikeMatch(match)) return false;
  if (filters.championId && match.championId !== filters.championId) return false;
  if (filters.positions.length && !filters.positions.includes(normalizePosition(match.teamPosition))) return false;
  if (filters.win === "win" && !match.win) return false;
  if (filters.win === "loss" && match.win) return false;
  if (filters.participantQuery.trim() && !matchIncludesParticipant(match, filters.participantQuery)) return false;
  const kda = Number(kdaRatio(match));
  const minKda = Number(filters.minKda);
  const maxKda = Number(filters.maxKda);
  if (filters.minKda && Number.isFinite(minKda) && kda < minKda) return false;
  if (filters.maxKda && Number.isFinite(maxKda) && kda > maxKda) return false;
  if (filters.premadeOnly && !hasPremadeRoster(match)) return false;
  if (filters.timeRange !== "all") {
    const timestamp = matchTimeMs(match);
    const cutoff = matchHistoryTimeRangeCutoffMs(filters);
    if (cutoff !== undefined && Number.isFinite(cutoff) && timestamp < cutoff) return false;
    if (filters.timeRange === "custom") {
      const end = filters.customEnd ? new Date(`${filters.customEnd}T23:59:59`).getTime() : Number.POSITIVE_INFINITY;
      if (Number.isFinite(end) && timestamp > end) return false;
    }
  }
  return true;
}

export function filterSummary(filters: MatchHistoryFilterState, championNames?: ReadonlyMap<number, string>): string {
  const parts: string[] = [];
  if (filters.championId) parts.push(championName(filters.championId, championNames));
  if (filters.positions.length) parts.push(filters.positions.map(positionName).filter(Boolean).join(" / "));
  if (filters.win === "win") parts.push("只看胜利");
  if (filters.win === "loss") parts.push("只看失败");
  if (filters.timeRange === "24h") parts.push("近 24 小时");
  if (filters.timeRange === "3d") parts.push("近 3 天");
  if (filters.timeRange === "7d") parts.push("近 7 天");
  if (filters.timeRange === "30d") parts.push("近 30 天");
  if (filters.timeRange === "custom") parts.push("自定义时间");
  if (filters.participantQuery.trim()) parts.push(`涉及 ${filters.participantQuery.trim()}`);
  if (filters.minKda || filters.maxKda) parts.push(`KDA ${filters.minKda || "0"}-${filters.maxKda || "∞"}`);
  if (filters.premadeOnly) parts.push("组队局");
  if (filters.showPractice) parts.push("含训练模式");
  if (filters.showRemakes) parts.push("含重开局");
  return parts.join(" · ");
}

export function mergeMatchDetails(details: MatchDetail[], selected?: MatchDetail): MatchDetail[] {
  if (!selected?.gameId) return details;
  return [selected, ...details.filter((detail) => detail.gameId !== selected.gameId)];
}

export function detailObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function detailArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(detailObject) : [];
}

export function detailNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function detailText(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function detailJungleParticipantsFor(detail: MatchCoreDetail | MatchDetail): DetailParticipant[] {
  const game = detailObject(detail.game);
  const identities = new Map(
    detailArray(game.participantIdentities).map((identity) => [
      detailNumber(identity.participantId),
      detailObject(identity.player),
    ]),
  );

  return detailArray(game.participants).map((participant) => ({
    ...participant,
    identity: identities.get(detailNumber(participant.participantId)) ?? detailObject(participant.identity),
    stats: detailObject(participant.stats),
  }));
}

export function detailJungleResolveOptions(detail: MatchCoreDetail | MatchDetail) {
  const game = detailObject(detail.game);
  return {
    mapId: detailNumber(game.mapId),
    gameMode: detailText(game.gameMode),
  };
}

export function detailJunglePlayerName(participant: DetailParticipant): string {
  const identity = detailObject(participant.identity);
  return detailText(identity.gameName)
    || detailText(identity.summonerName)
    || `玩家 ${detailNumber(participant.participantId)}`;
}

export function detailJunglePlayerRiotId(participant: DetailParticipant): string {
  const identity = detailObject(participant.identity);
  const tagLine = detailText(identity.tagLine);
  return tagLine ? `${detailJunglePlayerName(participant)} #${tagLine}` : detailJunglePlayerName(participant);
}

export function average(values: number[]): number {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}

export function buildOverview(matches: RecentMatch[]) {
  const wins = matches.filter((match) => match.win).length;
  const creepScoreMatches = matches.filter(shouldShowCreepScoreContext);
  const showCreepScore = matches.length > 0 && creepScoreMatches.length === matches.length;
  const championStats = new Map<number, { games: number; wins: number }>();
  matches.forEach((match) => {
    const current = championStats.get(match.championId) ?? { games: 0, wins: 0 };
    current.games += 1;
    current.wins += Number(match.win);
    championStats.set(match.championId, current);
  });
  return {
    games: matches.length,
    wins,
    losses: matches.length - wins,
    winRate: matches.length ? Math.round(wins / matches.length * 100) : 0,
    averageKda: average(matches.map((match) => Number(kdaRatio(match)))).toFixed(2),
    participation: percentageValue(average(matches.map((match) => match.killParticipation))),
    damage: average(matches.map((match) => match.damageToChampions)),
    csPerMinute: average(creepScoreMatches.map((match) =>
      match.creepScore / Math.max(1, match.durationSeconds / 60))).toFixed(1),
    showCreepScore,
    champions: [...championStats.entries()]
      .sort((left, right) => right[1].games - left[1].games || right[1].wins - left[1].wins)
      .slice(0, 12),
  };
}

export function collectEncounters(matches: RecentMatch[], side: "allyRoster" | "enemyRoster", selfPuuid?: string) {
  const players = new Map<string, MatchRosterPlayer & { games: number; wins: number }>();
  for (const match of matches) {
    for (const player of match[side] ?? []) {
      if (!player.puuid || player.puuid === selfPuuid) continue;
      const current = players.get(player.puuid) ?? { ...player, games: 0, wins: 0 };
      current.games += 1;
      current.wins += side === "allyRoster"
        ? Number(match.win)
        : Number(!match.win);
      players.set(player.puuid, current);
    }
  }
  return [...players.values()]
    .sort((left, right) => right.games - left.games || right.wins - left.wins)
    .slice(0, 5);
}

export function normalizeSearchQuery(value: string): string {
  const trimmed = value.replace(/＃/g, "#").replace(/\s+#\s*/g, "#").replace(/\s+/g, " ").trim();
  if (trimmed.includes("#")) return trimmed;
  const parts = trimmed.split(" ");
  if (parts.length >= 2) {
    const tag = parts[parts.length - 1];
    if (/^[\p{Letter}\p{Number}_-]{2,}$/u.test(tag)) {
      return `${parts.slice(0, -1).join(" ")}#${tag}`;
    }
  }
  return trimmed;
}

export function searchKey(value?: string): string {
  return (value ?? "").toLocaleLowerCase().replace(/\s+/g, "").replace(/＃/g, "#");
}

export function profileMatchesSearch(
  query: string,
  profile: Pick<FriendRankingEntry, "id" | "gameName" | "tagLine" | "region" | "platformId" | "gameStatus">,
): boolean {
  const needle = searchKey(query);
  if (!needle) return false;
  const riotId = profile.tagLine ? `${profile.gameName}#${profile.tagLine}` : "";
  return [
    profile.id,
    profile.gameName,
    profile.tagLine,
    riotId,
    profile.region,
    profile.platformId,
    profile.gameStatus,
  ].some((value) => searchKey(value).includes(needle));
}

export function profileFromQuickSummoner(summoner: QuickSummoner): FriendRankingEntry {
  return {
    id: summoner.id,
    gameName: summoner.gameName,
    tagLine: summoner.tagLine,
    profileIconId: summoner.profileIconId,
    region: summoner.region,
    platformId: summoner.platformId,
    availability: summoner.availability ?? "",
    gameStatus: summoner.gameStatus || summoner.label || "最近访问",
    isCurrentUser: false,
    privacy: "UNKNOWN",
    privacySource: null,
    ranked: [],
  };
}

export function profileFromRosterPlayer(
  player: MatchRosterPlayer,
  isCurrentUser = false,
): FriendRankingEntry {
  return {
    id: player.puuid,
    gameName: player.gameName,
    tagLine: player.tagLine,
    profileIconId: player.profileIconId,
    region: player.region,
    platformId: player.platformId,
    availability: "",
    gameStatus: isCurrentUser ? "当前账号" : "对局玩家",
    isCurrentUser,
    privacy: "UNKNOWN",
    privacySource: null,
    ranked: [],
  };
}

export function shortDate(timestamp: number): string {
  const date = matchDate(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}/${day} ${hour}:${minute}`;
}

export function friendPresenceRank(friend: Pick<FriendRankingEntry, "availability" | "isCurrentUser">): number {
  if (friend.isCurrentUser) return 0;
  switch (friend.availability.toLowerCase()) {
    case "dnd":
    case "online":
    case "chat":
      return 1;
    case "away":
      return 2;
    default:
      return 3;
  }
}

export function friendStatusLabel(friend: Pick<FriendRankingEntry, "availability" | "gameStatus" | "isCurrentUser">): string {
  if (friend.isCurrentUser) return "当前账号";
  const availability = friend.availability.toLowerCase();
  if (availability === "dnd") return friend.gameStatus || "游戏中";
  if (availability === "online" || availability === "chat") return friend.gameStatus || "在线";
  if (availability === "away") return "离开";
  return "离线";
}

export function rankedDivisionLabel(division?: string): string {
  return division && division.toUpperCase() !== "NA" ? ` ${division.toUpperCase()}` : "";
}

export function primaryRankedEntry(friend: FriendRankingEntry) {
  return friend.ranked.find((entry) => entry.queue === "RANKED_SOLO_5x5" && entry.tier !== "NA")
    ?? friend.ranked.find((entry) => entry.tier !== "NA");
}

export function searchRankLabel(friend: FriendRankingEntry): string {
  const ranked = primaryRankedEntry(friend);
  return ranked
    ? `${rankedTierName(ranked.tier)}${rankedDivisionLabel(ranked.division)} · ${ranked.leaguePoints} LP`
    : "未定级";
}

export function searchRecordLabel(friend: FriendRankingEntry): string {
  const ranked = primaryRankedEntry(friend);
  if (!ranked) return "暂无排位数据";
  return ranked.losses == null
    ? `${ranked.wins} 胜 · 负场暂无`
    : `${ranked.wins} 胜 ${ranked.losses} 负`;
}

export function shortPlayerId(id: string): string {
  return id.length > 18 ? `${id.slice(0, 8)}...${id.slice(-6)}` : id;
}

export function summonerMatchesQuery(item: Pick<QuickSummoner, "gameName" | "tagLine" | "label" | "gameStatus">, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [item.gameName, item.tagLine, item.label, item.gameStatus]
    .filter(Boolean)
    .some((value) => value?.toLocaleLowerCase().includes(needle));
}
