import type {
  CurrentGamePlayer,
  CurrentGamePlayerStats,
  CurrentGameRecentMatch,
  CurrentGameSnapshot,
  LeagueSnapshot,
  MatchRosterPlayer,
  RecentMatch,
} from "@leaguerift/game-bridge";

/** 模拟对局使用的英雄名称映射表 */
export const mockChampionNames = new Map<number, string>([
  [64, "盲僧"],
  [81, "伊泽瑞尔"],
  [84, "阿卡丽"],
  [222, "金克丝"],
  [412, "锤石"],
  [122, "德莱厄斯"],
  [60, "伊莉丝"],
  [238, "劫"],
  [145, "卡莎"],
  [117, "璐璐"],
  [51, "凯特琳"],
  [157, "亚索"],
  [103, "阿狸"],
  [104, "格雷福斯"],
  [67, "薇恩"],
  [86, "盖伦"],
  [89, "蕾欧娜"],
  [111, "诺提勒斯"],
  [120, "赫卡里姆"],
  [266, "亚托克斯"],
  [875, "瑟提"],
]);

/** 模拟数据生成的基准时间戳 */
export const mockNow = Date.now();

/** 模拟玩家基础资料 */
export type MockPlayerProfile = {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIconId: number;
};

const mockPlayers: Record<string, MockPlayerProfile> = {
  "blue-top": { puuid: "blue-top", gameName: "RiftPilot", tagLine: "TST", profileIconId: 29 },
  "blue-jungle": { puuid: "blue-jungle", gameName: "AkariJungle", tagLine: "TST", profileIconId: 4568 },
  "blue-mid": { puuid: "blue-mid", gameName: "MidSignal", tagLine: "TST", profileIconId: 588 },
  "blue-adc": { puuid: "blue-adc", gameName: "BotCarryLab", tagLine: "TST", profileIconId: 5361 },
  "blue-support": { puuid: "blue-support", gameName: "VisionAnchor", tagLine: "TST", profileIconId: 5080 },
  "red-top": { puuid: "red-top", gameName: "NorthTop", tagLine: "TST", profileIconId: 588 },
  "red-jungle": { puuid: "red-jungle", gameName: "SpiderPath", tagLine: "TST", profileIconId: 23 },
  "red-mid": { puuid: "red-mid", gameName: "ShadowMid", tagLine: "TST", profileIconId: 588 },
  "red-adc": { puuid: "red-adc", gameName: "VoidKaisa", tagLine: "TST", profileIconId: 588 },
  "red-support": { puuid: "red-support", gameName: "LuluTempo", tagLine: "TST", profileIconId: 588 },
};

/** 按 PUUID 读取模拟玩家身份资料 */
export function mockProfile(puuid: string): MockPlayerProfile {
  return mockPlayers[puuid] ?? { puuid, gameName: puuid, tagLine: "TST", profileIconId: 588 };
}

function recentMatch(
  index: number,
  championId: number,
  win: boolean,
  kills: number,
  deaths: number,
  assists: number,
  damageToChampions: number,
): CurrentGameRecentMatch {
  return {
    gameId: `TEST-${1000 + index}`,
    championId,
    queueId: index % 3 === 0 ? 420 : 430,
    teamPosition: ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"][index % 5],
    win,
    kills,
    deaths,
    assists,
    damageToChampions,
    goldEarned: 10_800 + index * 420,
    creepScore: 120 + index * 5,
    durationSeconds: 1_500 + index * 18,
    spellIds: index % 3 === 0 ? [4, 7] : index % 3 === 1 ? [7, 4] : [4, 14],
    visionScore: 12 + (index % 6) * 3,
    enemyMissingPings: index % 4 === 0 ? 11 : 2 + (index % 5),
    startedAt: mockNow - index * 3_600_000,
  };
}

function stats(input: {
  games: number;
  wins: number;
  kda: number;
  damage: number;
  gold: number;
  cs: number;
  champions: Array<[number, number, number]>;
  pattern: boolean[];
}): CurrentGamePlayerStats {
  const recent = input.pattern.map((win, index) =>
    recentMatch(
      index,
      input.champions[index % input.champions.length][0],
      win,
      win ? 7 + (index % 5) : 2 + (index % 4),
      win ? 2 + (index % 3) : 5 + (index % 4),
      5 + (index % 8),
      Math.round(input.damage * (0.72 + index * 0.035)),
    ),
  );

  return {
    games: input.games,
    wins: input.wins,
    losses: Math.max(0, input.games - input.wins),
    winRate: input.wins / Math.max(1, input.games),
    averageKda: input.kda,
    averageKills: Math.max(1, input.kda * 1.55),
    averageDeaths: 3.6,
    averageAssists: Math.max(2, input.kda * 2.1),
    averageDamage: input.damage,
    averageGold: input.gold,
    averageCs: input.cs,
    champions: input.champions.map(([championId, games, wins]) => ({ championId, games, wins })),
    recent,
  };
}

function player(input: {
  puuid: string;
  gameName: string;
  tagLine?: string;
  summonerLevel: number;
  profileIconId: number;
  championId: number;
  spellIds: number[];
  position: string;
  teamId: string;
  participantId: number;
  premadeGroupId?: string;
  isCurrentUser?: boolean;
  isFriend?: boolean;
  stats: CurrentGamePlayerStats;
}): CurrentGamePlayer {
  const profile = mockProfile(input.puuid);
  return {
    puuid: input.puuid,
    gameName: profile.gameName,
    tagLine: input.tagLine ?? profile.tagLine,
    summonerLevel: input.summonerLevel,
    profileIconId: profile.profileIconId || input.profileIconId,
    championId: input.championId,
    spellIds: input.spellIds,
    position: input.position,
    teamId: input.teamId,
    participantId: input.participantId,
    premadeGroupId: input.premadeGroupId,
    isCurrentUser: input.isCurrentUser ?? false,
    isFriend: input.isFriend ?? false,
    privacy: "UNKNOWN",
    ranked: [
      {
        queue: "RANKED_SOLO_5x5",
        tier: input.participantId % 3 === 0 ? "GOLD" : input.participantId % 3 === 1 ? "EMERALD" : "PLATINUM",
        division: input.participantId % 2 === 0 ? "II" : "IV",
        leaguePoints: 15 + input.participantId * 7,
        wins: 32 + input.participantId * 3,
        losses: 28 + input.participantId * 2,
      },
      {
        queue: "RANKED_FLEX_SR",
        tier: input.participantId % 4 === 0 ? "SILVER" : input.participantId % 4 === 1 ? "GOLD" : "PLATINUM",
        division: input.participantId % 2 === 0 ? "I" : "III",
        leaguePoints: 8 + input.participantId * 5,
        wins: 18 + input.participantId,
        losses: 16 + input.participantId,
      },
    ],
    stats: input.stats,
  };
}

/** 模拟十人选人阶段实时对局快照 */
export const mockOngoingSnapshot: CurrentGameSnapshot = {
  phase: "champ-select",
  queueId: 420,
  queueName: "单双排",
  mapId: 11,
  mapName: "召唤师峡谷",
  gameMode: "CLASSIC",
  localPuuid: "blue-jungle",
  collectedAt: new Date().toISOString(),
  premadeGroups: [
    { id: "A", teamId: "100", source: "party", playerPuuids: ["blue-top", "blue-jungle"] },
    { id: "B", teamId: "200", source: "history", playerPuuids: ["red-adc", "red-support"] },
  ],
  teams: [
    {
      id: "100",
      name: "蓝队",
      side: "blue",
      players: [
        player({
          puuid: "blue-top",
          gameName: "RiftPilot",
          summonerLevel: 930,
          profileIconId: 29,
          championId: 81,
          spellIds: [4, 12],
          position: "TOP",
          teamId: "100",
          participantId: 0,
          premadeGroupId: "A",
          isFriend: true,
          stats: stats({
            games: 20, wins: 8, kda: 2.37, damage: 15_858, gold: 11_920, cs: 181,
            champions: [[81, 4, 2], [51, 3, 2], [103, 3, 1], [157, 2, 1]],
            pattern: [true, false, false, false, false, true, false, true],
          }),
        }),
        player({
          puuid: "blue-jungle",
          gameName: "AkariJungle",
          summonerLevel: 486,
          profileIconId: 4568,
          championId: 64,
          spellIds: [11, 4],
          position: "JUNGLE",
          teamId: "100",
          participantId: 1,
          premadeGroupId: "A",
          isCurrentUser: true,
          stats: stats({
            games: 20, wins: 9, kda: 1.61, damage: 17_978, gold: 12_880, cs: 156,
            champions: [[64, 5, 3], [104, 4, 2], [60, 2, 1], [238, 1, 0]],
            pattern: [true, false, false, false, false, true, true, false],
          }),
        }),
        player({
          puuid: "blue-mid",
          gameName: "MidSignal",
          summonerLevel: 317,
          profileIconId: 588,
          championId: 84,
          spellIds: [4, 14],
          position: "MIDDLE",
          teamId: "100",
          participantId: 2,
          stats: stats({
            games: 20, wins: 8, kda: 2.17, damage: 17_270, gold: 12_120, cs: 196,
            champions: [[84, 4, 2], [103, 2, 1], [238, 1, 1], [157, 1, 0]],
            pattern: [false, true, false, true, false, true, false, false],
          }),
        }),
        player({
          puuid: "blue-adc",
          gameName: "BotCarryLab",
          summonerLevel: 215,
          profileIconId: 5361,
          championId: 222,
          spellIds: [4, 7],
          position: "BOTTOM",
          teamId: "100",
          participantId: 3,
          stats: stats({
            games: 20, wins: 10, kda: 2.83, damage: 22_137, gold: 13_540, cs: 211,
            champions: [[222, 3, 2], [145, 2, 1], [67, 1, 1], [51, 1, 0]],
            pattern: [true, false, false, true, true, false, true, false],
          }),
        }),
        player({
          puuid: "blue-support",
          gameName: "VisionAnchor",
          summonerLevel: 402,
          profileIconId: 5080,
          championId: 412,
          spellIds: [4, 14],
          position: "UTILITY",
          teamId: "100",
          participantId: 4,
          stats: stats({
            games: 20, wins: 11, kda: 3.05, damage: 8_930, gold: 8_820, cs: 43,
            champions: [[412, 5, 3], [117, 3, 2], [89, 2, 1], [111, 1, 1]],
            pattern: [true, true, false, true, false, true, false, true],
          }),
        }),
      ],
    },
    {
      id: "200",
      name: "红队",
      side: "red",
      players: [
        player({
          puuid: "red-top",
          gameName: "NorthTop",
          summonerLevel: 678,
          profileIconId: 588,
          championId: 122,
          spellIds: [4, 12],
          position: "TOP",
          teamId: "200",
          participantId: 5,
          stats: stats({
            games: 20, wins: 12, kda: 2.65, damage: 31_865, gold: 13_900, cs: 207,
            champions: [[122, 6, 5], [86, 5, 3], [266, 5, 2], [875, 1, 1]],
            pattern: [true, true, true, false, true, true, false, true],
          }),
        }),
        player({
          puuid: "red-jungle",
          gameName: "SpiderPath",
          summonerLevel: 258,
          profileIconId: 23,
          championId: 60,
          spellIds: [11, 4],
          position: "JUNGLE",
          teamId: "200",
          participantId: 6,
          stats: stats({
            games: 20, wins: 11, kda: 2.1, damage: 16_108, gold: 12_300, cs: 149,
            champions: [[60, 3, 2], [64, 2, 1], [104, 2, 1], [120, 1, 1]],
            pattern: [false, false, false, false, true, false, true, true],
          }),
        }),
        player({
          puuid: "red-mid",
          gameName: "ShadowMid",
          summonerLevel: 512,
          profileIconId: 588,
          championId: 238,
          spellIds: [4, 14],
          position: "MIDDLE",
          teamId: "200",
          participantId: 7,
          stats: stats({
            games: 20, wins: 9, kda: 1.67, damage: 23_335, gold: 12_840, cs: 190,
            champions: [[238, 6, 4], [84, 4, 2], [103, 2, 1], [157, 2, 0]],
            pattern: [false, true, false, false, true, false, true, false],
          }),
        }),
        player({
          puuid: "red-adc",
          gameName: "VoidKaisa",
          summonerLevel: 344,
          profileIconId: 588,
          championId: 145,
          spellIds: [4, 7],
          position: "BOTTOM",
          teamId: "200",
          participantId: 8,
          premadeGroupId: "B",
          stats: stats({
            games: 20, wins: 7, kda: 1.4, damage: 20_166, gold: 12_600, cs: 198,
            champions: [[145, 4, 2], [222, 2, 0], [51, 2, 1], [67, 2, 1]],
            pattern: [false, false, true, false, false, true, false, false],
          }),
        }),
        player({
          puuid: "red-support",
          gameName: "LuluTempo",
          summonerLevel: 721,
          profileIconId: 588,
          championId: 117,
          spellIds: [4, 3],
          position: "UTILITY",
          teamId: "200",
          participantId: 9,
          premadeGroupId: "B",
          stats: stats({
            games: 20, wins: 11, kda: 1.76, damage: 28_162, gold: 9_420, cs: 38,
            champions: [[117, 8, 5], [412, 3, 2], [89, 3, 1], [111, 1, 0]],
            pattern: [true, false, true, true, false, true, false, true],
          }),
        }),
      ],
    },
  ],
};

function roster(championId: number, puuid: string, fallbackName: string, teamPosition?: string): MatchRosterPlayer {
  const profile = mockProfile(puuid);
  return {
    championId,
    puuid,
    gameName: profile.gameName || fallbackName,
    tagLine: profile.tagLine,
    profileIconId: profile.profileIconId,
    teamPosition,
  };
}

/** 模拟近期 18 场战绩列表 */
export const mockOngoingMatches: RecentMatch[] = Array.from({ length: 18 }, (_, index) => {
  const championCycle = [64, 104, 60, 81, 222, 84];
  const win = index % 3 !== 1;
  return {
    gameId: `JG-${index + 1}`,
    queueId: index % 4 === 0 ? 430 : 420,
    mapId: 11,
    gameMode: "CLASSIC",
    gameType: "MATCHED_GAME",
    teamPosition: index < 8 ? "JUNGLE" : ["TOP", "MIDDLE", "BOTTOM"][index % 3],
    championId: championCycle[index % championCycle.length],
    championLevel: 14 + (index % 5),
    win,
    kills: win ? 7 + (index % 6) : 2 + (index % 4),
    deaths: win ? 2 + (index % 3) : 5 + (index % 4),
    assists: 6 + (index % 9),
    itemIds: [6630, 3071, 3053, 3158, 6333, 3364],
    creepScore: 145 + index * 3,
    damageToChampions: 15_000 + index * 1350,
    goldEarned: 11_200 + index * 420,
    visionScore: 18 + index,
    spellIds: index < 8 ? [11, 4] : [4, 12],
    perkIds: [8010, 9111, 9104, 8299, 8304, 8347],
    augmentIds: [],
    primaryStyleId: 8000,
    subStyleId: 8300,
    killParticipation: 0.45 + index * 0.01,
    damageShare: 0.21 + index * 0.005,
    allyChampionIds: [81, 64, 84, 222, 412],
    enemyChampionIds: [122, 60, 238, 145, 117],
    allyRoster: [
      roster(81, "blue-top", "RiftPilot", "TOP"),
      roster(64, "blue-jungle", "AkariJungle", "JUNGLE"),
      roster(84, "blue-mid", "MidSignal", "MIDDLE"),
      roster(222, "blue-adc", "BotCarryLab", "BOTTOM"),
      roster(412, "blue-support", "VisionAnchor", "UTILITY"),
    ],
    enemyRoster: [
      roster(122, "red-top", "NorthTop", "TOP"),
      roster(60, "red-jungle", "SpiderPath", "JUNGLE"),
      roster(238, "red-mid", "ShadowMid", "MIDDLE"),
      roster(145, "red-adc", "VoidKaisa", "BOTTOM"),
      roster(117, "red-support", "LuluTempo", "UTILITY"),
    ],
    durationSeconds: 1500 + index * 34,
    startedAt: mockNow - index * 4_200_000,
  };
});

/** 模拟本机英雄联盟完整首页快照 */
export const mockLeagueSnapshot: LeagueSnapshot = {
  phase: "champ-select",
  account: {
    puuid: "blue-jungle",
    region: "HN1",
    gameName: mockProfile("blue-jungle").gameName,
    tagLine: mockProfile("blue-jungle").tagLine,
    profileIconId: mockProfile("blue-jungle").profileIconId,
    summonerLevel: 486,
  },
  ranked: [
    { queue: "RANKED_SOLO_5x5", tier: "EMERALD", division: "IV", leaguePoints: 42, wins: 117, losses: 96 },
    { queue: "RANKED_FLEX_SR", tier: "PLATINUM", division: "II", leaguePoints: 68, wins: 54, losses: 43 },
  ],
  matches: mockOngoingMatches,
  friends: [
    { id: "blue-top", gameName: mockProfile("blue-top").gameName, availability: "chat", gameStatus: "在线" },
    { id: "blue-adc", gameName: mockProfile("blue-adc").gameName, availability: "dnd", gameStatus: "游戏中" },
    { id: "red-support", gameName: mockProfile("red-support").gameName, availability: "away", gameStatus: "离开" },
  ],
  champions: [...mockChampionNames.entries()].map(([id, name]) => ({ id, name, alias: String(id) })),
  assets: { champions: 168, skins: 642, chromas: 218, wardSkins: 41, profileIcons: 156, emotes: 92 },
  championMastery: {
    score: 7_826_430,
    topChampions: [
      { championId: 64, championLevel: 35, championPoints: 1_286_420, championPointsSinceLastLevel: 84_120, championPointsUntilNextLevel: 12_400, highestGrade: "S+", lastPlayTime: mockNow - 2 * 24 * 60 * 60 * 1000, tokensEarned: 2 },
      { championId: 81, championLevel: 22, championPoints: 842_115, championPointsSinceLastLevel: 42_115, championPointsUntilNextLevel: 8_300, highestGrade: "S", lastPlayTime: mockNow - 5 * 24 * 60 * 60 * 1000, tokensEarned: 1 },
      { championId: 84, championLevel: 19, championPoints: 631_204, championPointsSinceLastLevel: 31_204, championPointsUntilNextLevel: 14_900, highestGrade: "S-", lastPlayTime: mockNow - 8 * 24 * 60 * 60 * 1000 },
      { championId: 222, championLevel: 16, championPoints: 512_880, championPointsSinceLastLevel: 12_880, championPointsUntilNextLevel: 19_200, highestGrade: "A+", lastPlayTime: mockNow - 11 * 24 * 60 * 60 * 1000 },
      { championId: 412, championLevel: 15, championPoints: 456_390, championPointsSinceLastLevel: 56_390, championPointsUntilNextLevel: 6_800, highestGrade: "A", lastPlayTime: mockNow - 14 * 24 * 60 * 60 * 1000 },
      { championId: 145, championLevel: 13, championPoints: 338_220, championPointsSinceLastLevel: 38_220, championPointsUntilNextLevel: 10_500, highestGrade: "A", lastPlayTime: mockNow - 17 * 24 * 60 * 60 * 1000 },
      { championId: 517, championLevel: 12, championPoints: 286_930, championPointsSinceLastLevel: 24_930, championPointsUntilNextLevel: 11_700, highestGrade: "S", lastPlayTime: mockNow - 19 * 24 * 60 * 60 * 1000 },
      { championId: 117, championLevel: 11, championPoints: 241_780, championPointsSinceLastLevel: 17_780, championPointsUntilNextLevel: 9_100, highestGrade: "A+", lastPlayTime: mockNow - 23 * 24 * 60 * 60 * 1000 },
      { championId: 238, championLevel: 10, championPoints: 198_450, championPointsSinceLastLevel: 18_450, championPointsUntilNextLevel: 7_200, highestGrade: "A", lastPlayTime: mockNow - 27 * 24 * 60 * 60 * 1000 },
    ],
  },
  collectedAt: new Date(mockNow).toISOString(),
};
