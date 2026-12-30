import type { MatchDetail } from "@leaguerift/game-bridge";
import { mockNow, mockProfile } from "./snapshotAndMatches";

type MockDetailSeed = {
  puuid: string;
  championId: number;
  position: "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";
  spellIds: [number, number];
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  jungleCs?: number;
  gold: number;
  damage: number;
  taken: number;
  vision: number;
  level: number;
  items: number[];
  perkIds?: number[];
};

type MockDetailPlayer = ReturnType<typeof detailParticipant>;

const blueDetailSeeds: MockDetailSeed[] = [
  { puuid: "blue-top", championId: 81, position: "TOP", spellIds: [4, 12], kills: 4, deaths: 3, assists: 8, cs: 214, gold: 12_980, damage: 19_420, taken: 21_400, vision: 17, level: 15, items: [3078, 3042, 3158, 3035, 3026, 3340] },
  { puuid: "blue-jungle", championId: 64, position: "JUNGLE", spellIds: [11, 4], kills: 7, deaths: 2, assists: 6, cs: 32, jungleCs: 113, gold: 11_960, damage: 15_000, taken: 18_450, vision: 24, level: 14, items: [6630, 3071, 3053, 3158, 6333, 3364] },
  { puuid: "blue-mid", championId: 84, position: "MIDDLE", spellIds: [4, 14], kills: 9, deaths: 4, assists: 5, cs: 198, gold: 13_880, damage: 25_700, taken: 16_820, vision: 18, level: 16, items: [4633, 3157, 3020, 4645, 3089, 3364] },
  { puuid: "blue-adc", championId: 222, position: "BOTTOM", spellIds: [4, 7], kills: 12, deaths: 3, assists: 7, cs: 231, gold: 15_240, damage: 28_460, taken: 14_200, vision: 15, level: 15, items: [6672, 3031, 3085, 3006, 3036, 3363] },
  { puuid: "blue-support", championId: 412, position: "UTILITY", spellIds: [4, 14], kills: 1, deaths: 4, assists: 18, cs: 34, gold: 8_920, damage: 7_800, taken: 19_760, vision: 62, level: 13, items: [3869, 3190, 3107, 3117, 4643, 3364], perkIds: [8437, 8463, 8473, 8453, 8345, 8347] },
];

const redDetailSeeds: MockDetailSeed[] = [
  { puuid: "red-top", championId: 122, position: "TOP", spellIds: [4, 12], kills: 3, deaths: 6, assists: 4, cs: 202, gold: 11_870, damage: 20_160, taken: 28_900, vision: 14, level: 15, items: [6631, 3071, 3047, 3053, 6333, 3364] },
  { puuid: "red-jungle", championId: 60, position: "JUNGLE", spellIds: [11, 4], kills: 5, deaths: 5, assists: 6, cs: 26, jungleCs: 102, gold: 10_840, damage: 16_220, taken: 17_300, vision: 20, level: 13, items: [6653, 3157, 3020, 4637, 3135, 3364] },
  { puuid: "red-mid", championId: 238, position: "MIDDLE", spellIds: [4, 14], kills: 6, deaths: 7, assists: 2, cs: 187, gold: 12_150, damage: 23_680, taken: 18_900, vision: 13, level: 15, items: [6692, 3142, 3158, 6694, 3035, 3364] },
  { puuid: "red-adc", championId: 145, position: "BOTTOM", spellIds: [4, 7], kills: 8, deaths: 5, assists: 4, cs: 216, gold: 13_260, damage: 24_500, taken: 15_600, vision: 12, level: 14, items: [6672, 3124, 3006, 3085, 3036, 3363] },
  { puuid: "red-support", championId: 117, position: "UTILITY", spellIds: [4, 3], kills: 0, deaths: 6, assists: 12, cs: 27, gold: 7_640, damage: 6_420, taken: 15_900, vision: 54, level: 12, items: [3870, 6617, 3504, 3117, 3107, 3364], perkIds: [8214, 8226, 8237, 8232, 8473, 8453] },
];

function laneRole(position: MockDetailSeed["position"]): { lane: string; role: string } {
  if (position === "UTILITY") return { lane: "BOTTOM", role: "DUO_SUPPORT" };
  if (position === "BOTTOM") return { lane: "BOTTOM", role: "DUO_CARRY" };
  return { lane: position, role: "NONE" };
}

function detailStats(seed: MockDetailSeed, win: boolean): Record<string, unknown> {
  const perkIds = seed.perkIds ?? [8010, 9111, 9104, 8299, 8304, 8347];
  const physical = Math.round(seed.damage * (seed.position === "MIDDLE" || seed.championId === 60 ? 0.22 : 0.72));
  const magic = Math.round(seed.damage * (seed.position === "MIDDLE" || seed.championId === 60 ? 0.7 : 0.2));
  const trueDamage = Math.max(0, seed.damage - physical - magic);
  const itemSlots = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [`item${index}`, seed.items[index] ?? 0]));
  return {
    ...itemSlots,
    win,
    kills: seed.kills,
    deaths: seed.deaths,
    assists: seed.assists,
    champLevel: seed.level,
    goldEarned: seed.gold,
    totalMinionsKilled: seed.cs,
    neutralMinionsKilled: seed.jungleCs ?? 0,
    totalDamageDealtToChampions: seed.damage,
    physicalDamageDealtToChampions: physical,
    magicDamageDealtToChampions: magic,
    trueDamageDealtToChampions: trueDamage,
    totalDamageTaken: seed.taken,
    damageSelfMitigated: Math.round(seed.taken * 0.42),
    damageDealtToObjectives: seed.position === "JUNGLE" ? 18_600 : Math.round(seed.damage * 0.34),
    damageDealtToTurrets: seed.position === "BOTTOM" ? 5_420 : 1_900,
    totalHeal: seed.position === "UTILITY" ? 7_800 : 1_200,
    visionScore: seed.vision,
    wardsPlaced: Math.max(5, Math.round(seed.vision / 2)),
    wardsKilled: Math.max(1, Math.round(seed.vision / 5)),
    killingSprees: seed.kills >= 5 ? 2 : 1,
    largestKillingSpree: Math.max(1, Math.min(seed.kills, 5)),
    largestMultiKill: seed.kills >= 8 ? 3 : seed.kills >= 4 ? 2 : 1,
    doubleKills: seed.kills >= 4 ? 1 : 0,
    tripleKills: seed.kills >= 8 ? 1 : 0,
    quadraKills: 0,
    pentaKills: 0,
    longestTimeSpentLiving: 520,
    largestCriticalStrike: seed.position === "BOTTOM" ? 940 : 0,
    timeCCingOthers: seed.position === "UTILITY" ? 43 : 18,
    perk0: perkIds[0],
    perk1: perkIds[1],
    perk2: perkIds[2],
    perk3: perkIds[3],
    perk4: perkIds[4],
    perk5: perkIds[5],
    perkPrimaryStyle: perkIds[0] >= 8400 && perkIds[0] < 8500 ? 8400 : perkIds[0] >= 8200 && perkIds[0] < 8300 ? 8200 : 8000,
    perkSubStyle: perkIds[4] >= 8400 && perkIds[4] < 8500 ? 8400 : 8300,
    perk0Var1: seed.damage,
    perk0Var2: seed.kills + seed.assists,
    perk0Var3: 0,
    perk1Var1: Math.round(seed.gold / 22),
    perk1Var2: 0,
    perk1Var3: 0,
  };
}

function detailParticipant(seed: MockDetailSeed, teamId: 100 | 200, participantId: number, win: boolean) {
  const profile = mockProfile(seed.puuid);
  const role = laneRole(seed.position);
  return {
    participantId,
    teamId,
    puuid: seed.puuid,
    championId: seed.championId,
    summonerName: profile.gameName,
    riotIdGameName: profile.gameName,
    riotIdTagline: profile.tagLine,
    individualPosition: seed.position,
    teamPosition: seed.position,
    spell1Id: seed.spellIds[0],
    spell2Id: seed.spellIds[1],
    stats: detailStats(seed, win),
    timeline: role,
  };
}

function detailPlayersForSide(side: "blue" | "red"): MockDetailPlayer[] {
  const allyTeamId = side === "blue" ? 100 : 200;
  const enemyTeamId = side === "blue" ? 200 : 100;
  const allyStart = side === "blue" ? 1 : 6;
  const enemyStart = side === "blue" ? 6 : 1;
  return [
    ...blueDetailSeeds.map((seed, index) => detailParticipant(seed, allyTeamId, allyStart + index, true)),
    ...redDetailSeeds.map((seed, index) => detailParticipant(seed, enemyTeamId, enemyStart + index, false)),
  ].sort((left, right) => left.participantId - right.participantId);
}

function detailIdentities(players: MockDetailPlayer[]) {
  return players.map((player) => {
    const profile = mockProfile(String(player.puuid));
    return {
      participantId: player.participantId,
      player: {
        puuid: profile.puuid,
        gameName: profile.gameName,
        tagLine: profile.tagLine,
        summonerName: profile.gameName,
        profileIcon: profile.profileIconId,
      },
    };
  });
}

function detailTeams(side: "blue" | "red") {
  const blueWin = side === "blue";
  return [
    {
      teamId: 100,
      win: blueWin ? "Win" : "Fail",
      towerKills: blueWin ? 9 : 4,
      dragonKills: blueWin ? 3 : 1,
      baronKills: blueWin ? 1 : 0,
      inhibitorKills: blueWin ? 2 : 0,
      riftHeraldKills: blueWin ? 0 : 1,
      bans: [{ championId: 157 }, { championId: 103 }, { championId: 266 }, { championId: 120 }, { championId: 51 }],
      objectives: {
        tower: { kills: blueWin ? 9 : 4 },
        dragon: { kills: blueWin ? 3 : 1 },
        baron: { kills: blueWin ? 1 : 0 },
        inhibitor: { kills: blueWin ? 2 : 0 },
        riftHerald: { kills: blueWin ? 0 : 1 },
      },
    },
    {
      teamId: 200,
      win: blueWin ? "Fail" : "Win",
      towerKills: blueWin ? 4 : 9,
      dragonKills: blueWin ? 1 : 3,
      baronKills: blueWin ? 0 : 1,
      inhibitorKills: blueWin ? 0 : 2,
      riftHeraldKills: blueWin ? 1 : 0,
      bans: [{ championId: 64 }, { championId: 84 }, { championId: 222 }, { championId: 412 }, { championId: 122 }],
      objectives: {
        tower: { kills: blueWin ? 4 : 9 },
        dragon: { kills: blueWin ? 1 : 3 },
        baron: { kills: blueWin ? 0 : 1 },
        inhibitor: { kills: blueWin ? 0 : 2 },
        riftHerald: { kills: blueWin ? 1 : 0 },
      },
    },
  ];
}

function frame(
  minute: number,
  x: number,
  y: number,
  jungleMinionsKilled: number,
  level: number,
  damage: number,
  events: Record<string, unknown>[] = [],
  participantId = 2,
) {
  return {
    timestamp: minute * 60_000,
    participantFrames: {
      [participantId]: {
        participantId,
        position: { x, y },
        level,
        totalGold: 500 + minute * 520,
        xp: 280 + minute * 360,
        minionsKilled: 0,
        jungleMinionsKilled,
        neutralMinionsKilled: jungleMinionsKilled,
        championStats: { level },
        damageStats: { totalDamageDoneToChampions: damage },
      },
    },
    events,
  };
}

function lanePosition(position: string, teamId: number): { x: number; y: number } {
  const blueSide = teamId === 100;
  switch (position) {
    case "TOP":
      return blueSide ? { x: 3000, y: 12_100 } : { x: 12_000, y: 3000 };
    case "JUNGLE":
      return blueSide ? { x: 6400, y: 7900 } : { x: 8600, y: 7100 };
    case "MIDDLE":
      return { x: 7400, y: 7400 };
    case "BOTTOM":
    case "UTILITY":
      return blueSide ? { x: 12_100, y: 3000 } : { x: 3000, y: 12_100 };
    default:
      return { x: 7500, y: 7500 };
  }
}

function enrichFramePlayers(baseFrame: ReturnType<typeof frame>, players: MockDetailPlayer[]) {
  const minute = Math.max(0, Math.round(baseFrame.timestamp / 60_000));
  const participantFrames = { ...baseFrame.participantFrames };
  for (const player of players) {
    const id = player.participantId;
    const stats = player.stats as Record<string, number>;
    const existing = participantFrames[id] as { position?: { x: number; y: number }; level?: number } | undefined;
    const level = Number(existing?.level) || Math.min(stats.champLevel || 18, 1 + Math.floor(minute / 2));
    const csTotal = Math.round(((stats.totalMinionsKilled || 0) + (stats.neutralMinionsKilled || 0)) * Math.min(1, minute / 25));
    const jungleCs = player.individualPosition === "JUNGLE" ? Math.round(csTotal * 0.78) : 0;
    const position = existing?.position ?? lanePosition(String(player.individualPosition), Number(player.teamId));
    participantFrames[id] = {
      participantId: id,
      position,
      level,
      totalGold: Math.round((stats.goldEarned || 0) * Math.min(1, (minute + 2) / 27)),
      xp: Math.round(Number(level) * 650 + minute * 120),
      minionsKilled: Math.max(0, csTotal - jungleCs),
      jungleMinionsKilled: jungleCs,
      neutralMinionsKilled: jungleCs,
      championStats: { level },
      damageStats: {
        totalDamageDoneToChampions: Math.round((stats.totalDamageDealtToChampions || 0) * Math.min(1, minute / 25)),
      },
    };
  }
  return { ...baseFrame, participantFrames };
}

function jungleDetail(gameId: string, start: "blue" | "red" | "raptors", lane: "top" | "mid" | "bot", side: "blue" | "red" = "blue"): MatchDetail {
  const participantId = side === "blue" ? 2 : 7;
  const teamId = side === "blue" ? 100 : 200;
  const enemyParticipantId = side === "blue" ? 7 : 2;
  const enemyTeamId = side === "blue" ? 200 : 100;
  const assistParticipantIds = side === "blue" ? [3, 4] : [8, 9];
  const startPositions = side === "blue"
    ? { blue: [3830, 7880], red: [7760, 4010], raptors: [6970, 5460] } satisfies Record<string, [number, number]>
    : { blue: [10990, 7000], red: [7060, 10870], raptors: [7850, 9420] } satisfies Record<string, [number, number]>;
  const gankPositions = { top: [2800, 11800], mid: [7200, 7200], bot: [12000, 2600] } satisfies Record<string, [number, number]>;
  const [sx, sy] = startPositions[start];
  const [gx, gy] = gankPositions[lane];
  const detailPlayers = detailPlayersForSide(side);
  const detailFrames = [
    frame(0, sx, sy, 0, 1, 0, [], participantId),
    frame(1, sx, sy, 4, 2, 0, [], participantId),
    frame(2, sx + 400, sy - 1200, 10, 2, 0, [], participantId),
    frame(3, gx, gy, 16, 3, 320, [{ type: "CHAMPION_KILL", timestamp: 170_000, killerId: participantId, victimId: enemyParticipantId, assistingParticipantIds: [], position: { x: gx, y: gy } }], participantId),
    frame(4, gx + 300, gy + 200, 20, 4, 760, [{ type: "CHAMPION_KILL", timestamp: 232_000, killerId: assistParticipantIds[1], victimId: enemyParticipantId + 2, assistingParticipantIds: [participantId], position: { x: gx + 300, y: gy + 200 } }], participantId),
    frame(5, 7900, 5200, 28, 5, 820, [], participantId),
    frame(6, 9000, 4200, 34, 6, 920, [], participantId),
    frame(7, 9800, 3600, 42, 6, 1080, [], participantId),
    frame(8, 9800, 4200, 50, 7, 1260, [{ type: "ELITE_MONSTER_KILL", timestamp: 505_000, monsterType: "DRAGON", killerId: participantId, killerTeamId: teamId, assistingParticipantIds: [], position: { x: 9800, y: 4200 } }], participantId),
    frame(9, 5200, 9800, 58, 8, 1450, [], participantId),
    frame(10, 4500, 10_500, 66, 8, 1660, [{ type: "ELITE_MONSTER_KILL", timestamp: 620_000, monsterType: "HORDE", killerId: participantId, killerTeamId: teamId, assistingParticipantIds: [assistParticipantIds[0]], position: { x: 5200, y: 10_000 } }], participantId),
    frame(11, 3900, 10_900, 74, 9, 1860, [], participantId),
    frame(12, 7400, 7600, 82, 9, 2120, [{ type: "CHAMPION_KILL", timestamp: 710_000, killerId: participantId, victimId: enemyParticipantId + 1, assistingParticipantIds: [assistParticipantIds[0]], position: { x: 7400, y: 7600 } }], participantId),
    frame(13, 10_800, 6500, 90, 10, 2360, [], participantId),
    frame(14, 11_300, 5600, 98, 10, 2650, [], participantId),
    frame(16, 5200, 9800, 110, 11, 2920, [{ type: "ELITE_MONSTER_KILL", timestamp: 960_000, monsterType: "RIFTHERALD", killerId: enemyParticipantId, killerTeamId: enemyTeamId, assistingParticipantIds: [], position: { x: 5200, y: 9800 } }], participantId),
    frame(20, 5000, 10_200, 132, 13, 3560, [{ type: "ELITE_MONSTER_KILL", timestamp: 1_235_000, monsterType: "BARON_NASHOR", killerId: participantId, killerTeamId: teamId, assistingParticipantIds: assistParticipantIds, position: { x: 5000, y: 10_200 } }], participantId),
  ].map((entry) => enrichFramePlayers(entry, detailPlayers));

  return {
    gameId,
    platformId: "HN1",
    gameSource: "lcu",
    timelineSource: "lcu",
    game: {
      mapId: 11,
      queueId: 420,
      gameQueueConfigId: 420,
      queueName: "单双排",
      gameMode: "CLASSIC",
      gameType: "MATCHED_GAME",
      gameDuration: 1500,
      gameCreation: mockNow - 1_800_000,
      gameVersion: "15.12.1",
      participants: detailPlayers,
      participantIdentities: detailIdentities(detailPlayers),
      teams: detailTeams(side),
    },
    timeline: {
      frames: detailFrames,
    },
  };
}

/** 模拟带完整时间线的 5 场打野单局详情样本 */
export const mockOngoingJungleDetails: MatchDetail[] = [
  jungleDetail("JG-1", "blue", "mid"),
  jungleDetail("JG-2", "red", "top", "red"),
  jungleDetail("JG-3", "blue", "bot"),
  jungleDetail("JG-4", "raptors", "mid"),
  jungleDetail("JG-5", "blue", "bot"),
];
