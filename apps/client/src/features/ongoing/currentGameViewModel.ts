import { currentJungler } from "./currentJungler";
import { showOrdinaryPerks } from "../game-data/display/gameDataModeRules";
import { readArenaAugmentIds } from "../matches/arena/resolveArenaAugments";
import type {
  CurrentGamePlayer,
  CurrentGameSnapshot,
  CurrentGameTeam,
} from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import {
  getChampionIcon,
  getLaneIcon,
  getProfileIcon,
} from "../../shared/assets/lolAssetResolver";
import type { OngoingMetricKey } from "./OngoingReadOnlyModel";
import {
  lanePositionShort,
  lanePositionText,
  resolveCurrentPosition,
} from "./resolveCurrentPosition";
import { buildPlayerHeaderCompactVM } from "./playerCardAdapter";
import {
  buildPlayerCardTags,
  buildPlayerStatsSummary,
  defaultPlayerCardTagSettings,
  type PlayerCardTagSettings,
  type SavedPlayerInfoVM,
} from "./playerCardTags";
import {
  buildPlayerChampionUsage,
  type ChampionMasteryVM,
  type ChampionUsageMode,
} from "./playerChampionUsage";
import { buildOngoingMatchHistoryItems } from "./matchHistorySummaryAdapter";
import {
  buildAkariScore,
  buildRankVM,
  buildTags,
  calcLeagueRiftScore,
  compactMetric,
  currentQueueWinRate,
  defaultMatchHistoryVisibleCount,
  displayName,
  draftFloorText,
  floorFixed,
  floorText,
  importantChampionIcons,
  percent,
  perkIcons,
  recentLaneIcons,
  scoreTone,
  sideFrom,
  spellIcons,
  teamIdFrom,
  teamOrderFallback,
  toRecentMatchSummary,
  uniqueRecentChampionIcons,
} from "./view-model/formatters";
import type {
  BuildCurrentGamePlayerCardVMInput,
  CurrentGamePlayerCardVM,
  PlayerCardBuildCache,
} from "./view-model/types";

export type {
  BuildCurrentGamePlayerCardVMInput,
  CurrentGamePlayerCardVM,
  CurrentGameTeamVM,
  CurrentQueueWinRateVM,
  IconVM,
  JunglePreferenceTriggerVM,
  LanePosition,
  PlayerCardBuildCache,
  PlayerTagType,
  PlayerTagVM,
  RankVM,
  ScoreTone,
} from "./view-model/types";
export { buildCurrentGameTeamVM } from "./view-model/team";

function buildPlayerCardVM(
  player: CurrentGamePlayer,
  team: CurrentGameTeam,
  teamIndex: number,
  playerIndex: number,
  snapshot: CurrentGameSnapshot,
  championNames?: ReadonlyMap<number, string>,
  playerCardTagSettings: PlayerCardTagSettings = defaultPlayerCardTagSettings,
  championUsageMode: ChampionUsageMode = "recent",
  showMatchHistoryItemBorder = false,
  matchHistoryVisibleCount = defaultMatchHistoryVisibleCount,
  matchHistoryLoading = false,
  teamDamageTotal = 0,
  teamGoldTotal = 0,
): CurrentGamePlayerCardVM {
  const teamId = teamIdFrom(team, teamIndex);
  const side = sideFrom(team, teamIndex);
  const position = resolveCurrentPosition({
    position: player.position,
    spells: player.spellIds,
    fallbackByTeamOrder: teamOrderFallback[playerIndex] ?? null,
  });
  const stats = player.stats;
  const score = calcLeagueRiftScore(stats);
  const championId = player.championId ?? 0;
  const recentMatches = stats?.recent ?? [];
  const soloRank = buildRankVM(player.ranked?.find((entry) => entry.queue === "RANKED_SOLO_5x5"), "RANKED_SOLO_5x5");
  const flexRank = buildRankVM(player.ranked?.find((entry) => entry.queue === "RANKED_FLEX_SR"), "RANKED_FLEX_SR");
  const avatarIconUrl = championId ? getChampionIcon(championId) : getProfileIcon(player.profileIconId);
  const isJungle = currentJungler(snapshot, team)?.puuid === player.puuid;
  const header = buildPlayerHeaderCompactVM({ player, championNames });
  const extraPlayer = player as CurrentGamePlayer & {
    savedInfo?: SavedPlayerInfoVM;
    championMastery?: ChampionMasteryVM[] | Record<number, ChampionMasteryVM>;
  };
  const summary = buildPlayerStatsSummary({ stats, teamDamageTotal, teamGoldTotal });
  const cardMetrics: Record<OngoingMetricKey, string> = {
    winRate: stats ? percent(stats.winRate) : "--",
    kda: stats ? floorFixed(stats.averageKda, 2) : "--",
    score: stats ? floorFixed(score, 1) : "--",
    damage: stats ? compactMetric(stats.averageDamage) : "--",
    gold: stats ? compactMetric(stats.averageGold) : "--",
    cs: stats ? compactMetric(stats.averageCs) : "--",
    games: stats ? compactMetric(stats.games) : "--",
  };
  const cardTags = buildPlayerCardTags({
    puuid: player.puuid,
    isSelf: player.isCurrentUser,
    side,
    summoner: { privacy: player.privacy },
    savedInfo: extraPlayer.savedInfo ?? null,
    encounterInfo: player.encounterInfo,
    playerStats: summary
      ? {
        summary,
        akariScore: buildAkariScore(score, stats),
      }
      : null,
    premadeTeamId: player.premadeGroupId ?? null,
    position,
    settings: playerCardTagSettings,
  });
  const championUsage = buildPlayerChampionUsage({
    mode: championUsageMode,
    playerStats: stats,
    championMastery: extraPlayer.championMastery,
    championNames,
  });

  return {
    puuid: player.puuid,
    platformId: player.platformId ?? snapshot.platformId,
    region: player.region ?? snapshot.region,
    participantId: player.participantId,
    premadeGroupId: player.premadeGroupId,
    draftFloorText: snapshot.phase === "champ-select" || snapshot.phase === "ready-check"
      ? draftFloorText(player.participantId)
      : undefined,
    header,
    gameName: player.gameName,
    tagLine: player.tagLine,
    profileIconId: player.profileIconId,
    displayName: displayName(player),
    teamId,
    side,
    position,
    positionText: lanePositionText(position),
    positionShort: lanePositionShort(position),
    positionIconUrl: getLaneIcon(position),
    championId,
    championName: championName(championId, championNames),
    championIconUrl: getChampionIcon(championId),
    avatarIconUrl,
    level: player.summonerLevel,
    levelText: floorText(player),
    soloRank,
    flexRank,
    currentQueueWinRate: currentQueueWinRate(stats),
    cardMetrics,
    kda: stats?.averageKda ?? null,
    kdaText: stats ? floorFixed(stats.averageKda, 2) : "无",
    score,
    scoreText: stats ? floorFixed(score, 1) : "--",
    scoreTone: scoreTone(score, stats),
    spells: spellIcons(player.spellIds),
    perks: showOrdinaryPerks(snapshot, readArenaAugmentIds(player)) ? perkIcons(player) : [],
    augments: readArenaAugmentIds(player).map((id) => ({ id })),
    recentChampions: uniqueRecentChampionIcons(recentMatches, championNames),
    importantChampions: importantChampionIcons(stats, championNames),
    recentLaneIcons: recentLaneIcons(recentMatches),
    matchHistory: {
      items: buildOngoingMatchHistoryItems({
        summaries: recentMatches,
        puuid: player.puuid,
        championNames,
        gameMode: snapshot.gameMode,
        mapId: snapshot.mapId,
      }),
      loading: player.summaryStatus === "queued" || Boolean(player.summaryLoading) || (matchHistoryLoading && !stats),
      error: player.summaryError ?? null,
      showBorder: showMatchHistoryItemBorder,
      visibleCount: matchHistoryVisibleCount,
    },
    jungleSourceMatches: recentMatches.map((match) => toRecentMatchSummary(match, snapshot)).slice(0, 20),
    tags: buildTags(player, position, stats, score),
    cardTags,
    championUsage,
    isCurrentUser: player.isCurrentUser,
    isFriend: player.isFriend,
    isJungle,
    junglePreference: isJungle
      ? {
        enabled: true,
        loading: false,
        briefText: "打野偏好",
        sampleCount: stats?.recent.filter((match) => resolveCurrentPosition({ teamPosition: match.teamPosition }) === "JUNGLE").length,
      }
      : null,
  };
}

function buildCachedPlayerCardVM(
  cache: PlayerCardBuildCache | undefined,
  player: CurrentGamePlayer,
  team: CurrentGameTeam,
  teamIndex: number,
  playerIndex: number,
  snapshot: CurrentGameSnapshot,
  championNames: ReadonlyMap<number, string> | undefined,
  playerCardTagSettings: PlayerCardTagSettings,
  championUsageMode: ChampionUsageMode,
  showMatchHistoryItemBorder: boolean,
  matchHistoryVisibleCount: number,
  matchHistoryLoading: boolean,
  teamDamageTotal: number,
  teamGoldTotal: number,
): CurrentGamePlayerCardVM {
  const key = player.puuid || `${team.id}:${playerIndex}`;
  const cached = cache?.get(key);
  if (cached
    && cached.source === player
    && cached.teamId === team.id
    && cached.teamIndex === teamIndex
    && cached.playerIndex === playerIndex
    && cached.phase === snapshot.phase
    && cached.mapId === snapshot.mapId
    && cached.gameMode === snapshot.gameMode
    && cached.championNames === championNames
    && cached.playerCardTagSettings === playerCardTagSettings
    && cached.championUsageMode === championUsageMode
    && cached.showMatchHistoryItemBorder === showMatchHistoryItemBorder
    && cached.matchHistoryVisibleCount === matchHistoryVisibleCount
    && cached.matchHistoryLoading === matchHistoryLoading
    && cached.teamDamageTotal === teamDamageTotal
    && cached.teamGoldTotal === teamGoldTotal) {
    return cached.vm;
  }
  const vm = buildPlayerCardVM(
    player,
    team,
    teamIndex,
    playerIndex,
    snapshot,
    championNames,
    playerCardTagSettings,
    championUsageMode,
    showMatchHistoryItemBorder,
    matchHistoryVisibleCount,
    matchHistoryLoading,
    teamDamageTotal,
    teamGoldTotal,
  );
  cache?.set(key, {
    source: player,
    teamId: team.id,
    teamIndex,
    playerIndex,
    phase: snapshot.phase,
    mapId: snapshot.mapId,
    gameMode: snapshot.gameMode,
    championNames,
    playerCardTagSettings,
    championUsageMode,
    showMatchHistoryItemBorder,
    matchHistoryVisibleCount,
    matchHistoryLoading,
    teamDamageTotal,
    teamGoldTotal,
    vm,
  });
  return vm;
}

/** 按 PUUID 粒度缓存的卡片选择器；缓存键为玩家身份而非页面快照。 */
export function buildCurrentGamePlayerCardVM({
  cache,
  player,
  team,
  teamIndex,
  playerIndex,
  snapshot,
  championNames,
  playerCardTagSettings = defaultPlayerCardTagSettings,
  championUsageMode = "recent",
  showMatchHistoryItemBorder = false,
  matchHistoryVisibleCount = defaultMatchHistoryVisibleCount,
  matchHistoryLoading = false,
  teamDamageTotal = 0,
  teamGoldTotal = 0,
}: BuildCurrentGamePlayerCardVMInput): CurrentGamePlayerCardVM {
  return buildCachedPlayerCardVM(
    cache,
    player,
    team,
    teamIndex,
    playerIndex,
    snapshot,
    championNames,
    playerCardTagSettings,
    championUsageMode,
    showMatchHistoryItemBorder,
    matchHistoryVisibleCount,
    matchHistoryLoading,
    teamDamageTotal,
    teamGoldTotal,
  );
}
