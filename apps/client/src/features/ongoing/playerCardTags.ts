import type { CareerPrivacy, CurrentGamePlayerStats, EncounterSummary } from "@leaguerift/game-bridge";
import type { LanePosition } from "./resolveCurrentPosition";

export type PlayerCardTagType =
  | "self"
  | "tagged"
  | "premade"
  | "high-win-rate"
  | "met"
  | "privacy-private"
  | "winning-streak"
  | "losing-streak"
  | "akari-loved"
  | "suspicious-flash"
  | "easy-gank"
  | "cs-per-minute"
  | "kill-damage-efficiency"
  | "solo-kills"
  | "team-damage-share"
  | "team-damage-taken-share"
  | "team-gold-share"
  | "damage-gold-efficiency"
  | "enemy-missing-pings"
  | "vision-score"
  | "akari-score";

export interface PlayerCardTagSettings {
  showPremadeTeamTag: boolean;
  showSuspiciousFlashPositionTag: boolean;
  showWinningStreakTag: boolean;
  showLosingStreakTag: boolean;
  showSoloKillsTag: boolean;
  showEasyGankTag: boolean;
  showGreatPerformanceTag: boolean;
  showAverageTeamDamageTag: boolean;
  showAverageTeamDamageTakenTag: boolean;
  showAverageTeamGoldTag: boolean;
  showAverageCsPerMinuteTag: boolean;
  showAverageDamageGoldEfficiencyTag: boolean;
  showAverageEnemyMissingPingsTag: boolean;
  showAverageVisionScoreTag: boolean;
  showAverageKillDamageEfficiencyTag: boolean;
  showSelfTag: boolean;
  showMetTag: boolean;
  showTaggedTag: boolean;
  showWinRateTeamTag: boolean;
  showPrivacyTag: boolean;
  showAkariScoreTag: boolean;
}

export interface PlayerCardTagVM {
  id: string;
  type: PlayerCardTagType;
  text: string;
  className: string;
  tooltip?: string;
  order: number;
  encounterInfo?: EncounterSummary;
}

export interface PlayerStatsSummaryVM {
  count: number;
  wins: number;
  losses: number;
  winRate: number;
  winningStreak: number;
  losingStreak: number;
  flashOnD: number;
  flashOnF: number;
  avgSoloKills?: number | null;
  avgCsPerMinute?: number | null;
  avgKillDamageEfficiency?: number | null;
  avgSoloDeaths?: number | null;
  avgChampionDamagePercentageOfTeam?: number | null;
  avgDamageTakenPercentageOfTeam?: number | null;
  avgGoldPercentageOfTeam?: number | null;
  avgDamageGoldEfficiency?: number | null;
  avgEnemyMissingPings?: number | null;
  avgVisionScore?: number | null;
  avgEarlyDeathsWithEnemyJunglerInvolved?: number | null;
  earlyDeathsWithEnemyJunglerInvolvedGamesCount?: number;
  metricSampleCounts?: Partial<Record<PlayerCardTagType, number>>;
}

export interface AkariScoreVM {
  total: number;
  outstanding: boolean;
  extraordinary: boolean;
  dmgScore?: number;
  dmgTakenScore?: number;
  goldScore?: number;
  csScore?: number;
  participationScore?: number;
  kdaScore?: number;
  winRateScore?: number;
}

export interface SavedPlayerInfoVM {
  tags: string[];
  lastMetAt?: number | string | null;
}

export interface PlayerCardTagsContext {
  puuid: string;
  isSelf: boolean;
  side: "blue" | "red" | null;
  summoner: { privacy: CareerPrivacy } | null;
  savedInfo: SavedPlayerInfoVM | null;
  encounterInfo?: EncounterSummary;
  playerStats: {
    summary: PlayerStatsSummaryVM;
    akariScore?: AkariScoreVM | null;
  } | null;
  premadeTeamId: string | null;
  position: LanePosition | null;
  settings: PlayerCardTagSettings;
}

export const defaultPlayerCardTagSettings: PlayerCardTagSettings = {
  showPremadeTeamTag: true,
  showSuspiciousFlashPositionTag: true,
  showWinningStreakTag: true,
  showLosingStreakTag: true,
  showSoloKillsTag: true,
  showEasyGankTag: true,
  showGreatPerformanceTag: true,
  showAverageTeamDamageTag: false,
  showAverageTeamDamageTakenTag: false,
  showAverageTeamGoldTag: false,
  showAverageCsPerMinuteTag: false,
  showAverageDamageGoldEfficiencyTag: false,
  showAverageEnemyMissingPingsTag: false,
  showAverageVisionScoreTag: false,
  showAverageKillDamageEfficiencyTag: true,
  showSelfTag: true,
  showMetTag: true,
  showTaggedTag: true,
  showWinRateTeamTag: true,
  showPrivacyTag: true,
  showAkariScoreTag: false,
};

export const playerCardTagSettingOptions: Array<{ key: keyof PlayerCardTagSettings; label: string }> = [
  { key: "showPremadeTeamTag", label: "预组队文本" },
  { key: "showWinningStreakTag", label: "连胜场次" },
  { key: "showLosingStreakTag", label: "连败场次" },
  { key: "showSoloKillsTag", label: "场均单杀次数" },
  { key: "showEasyGankTag", label: "好抓/难抓标记" },
  { key: "showAverageTeamDamageTag", label: "场均队伍伤害" },
  { key: "showAverageTeamDamageTakenTag", label: "场均队伍承伤" },
  { key: "showSuspiciousFlashPositionTag", label: "闪现异常位置检测" },
  { key: "showAverageTeamGoldTag", label: "场均队伍经济" },
  { key: "showAverageCsPerMinuteTag", label: "分均补兵" },
  { key: "showAverageDamageGoldEfficiencyTag", label: "伤害经济效率" },
  { key: "showGreatPerformanceTag", label: "优异标记" },
  { key: "showMetTag", label: "遇到过的玩家" },
  { key: "showTaggedTag", label: "已标记的玩家" },
  { key: "showSelfTag", label: "自己标记" },
  { key: "showWinRateTeamTag", label: "超高胜率标记" },
  { key: "showPrivacyTag", label: "生涯隐藏标记" },
  { key: "showAverageEnemyMissingPingsTag", label: "场均敌方消失信号数" },
  { key: "showAverageVisionScoreTag", label: "场均视野得分" },
  { key: "showAverageKillDamageEfficiencyTag", label: "场均击杀伤害效率" },
  { key: "showAkariScoreTag", label: "Akari Score" },
];

export function normalizePlayerCardTagSettings(value: unknown): PlayerCardTagSettings {
  const input = typeof value === "object" && value !== null ? value as Partial<PlayerCardTagSettings> : {};
  return Object.fromEntries(
    Object.entries(defaultPlayerCardTagSettings).map(([key, defaultValue]) => [
      key,
      typeof input[key as keyof PlayerCardTagSettings] === "boolean"
        ? input[key as keyof PlayerCardTagSettings]
        : defaultValue,
    ]),
  ) as PlayerCardTagSettings;
}

function trim1(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function percent0(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function tag(
  id: string,
  type: PlayerCardTagType,
  text: string,
  className: string,
  order: number,
  tooltip?: string,
): PlayerCardTagVM {
  return { id, type, text, className, order, tooltip };
}

function buildEasyGankTag(summary: PlayerStatsSummaryVM): PlayerCardTagVM | null {
  const value = summary.avgEarlyDeathsWithEnemyJunglerInvolved;
  const count = summary.earlyDeathsWithEnemyJunglerInvolvedGamesCount ?? 0;
  if (value == null || !Number.isFinite(value) || value < 0 || !Number.isSafeInteger(count) || count <= 0) return null;
  const tooltip = `最近 ${count} 场有效召唤师峡谷经典对局中，15 分钟前被敌方打野参与击杀共 ${Math.round(value * count)} 次，场均 ${value.toFixed(2)} 次。仅计时间线中敌方打野击杀或助攻的死亡事件；缺失时间线或无法确认敌方打野的对局不计入样本。`;
  if (value > 2) return tag("easy-gank-very", "easy-gank", "非常好抓", "very-easy-gank", 120, tooltip);
  if (value >= 1.5) return tag("easy-gank", "easy-gank", "好抓", "easy-gank", 120, tooltip);
  if (value >= 1) return null;
  return tag("hard-gank", "easy-gank", "难抓", "hard-gank", 120, tooltip);
}

export function buildPlayerCardTags(ctx: PlayerCardTagsContext): PlayerCardTagVM[] {
  const tags: PlayerCardTagVM[] = [];
  const settings = ctx.settings;
  const summary = ctx.playerStats?.summary;
  const score = ctx.playerStats?.akariScore;

  if (settings.showSelfTag && ctx.isSelf) {
    tags.push(tag("self", "self", "自己", "self", 10));
  }

  if (settings.showTaggedTag && ctx.savedInfo?.tags.length && !ctx.isSelf) {
    tags.push(tag(
      "tagged",
      "tagged",
      "已标记",
      "tagged",
      20,
      `已标记：${ctx.savedInfo.tags.join("、")}`,
    ));
  }

  if (settings.showPremadeTeamTag && ctx.premadeTeamId) {
    tags.push(tag("premade", "premade", `小队 ${ctx.premadeTeamId}`, "premade", 40));
  }

  if (settings.showWinRateTeamTag && summary && summary.count >= 16 && summary.winRate >= 0.85) {
    tags.push(tag(
      "high-win-rate",
      "high-win-rate",
      "极高胜率",
      "win-rate-team",
      50,
      `近期 ${summary.count} 场 ${summary.wins} 胜，胜率 ${percent0(summary.winRate)}。`,
    ));
  }

  if (settings.showMetTag && (ctx.encounterInfo?.total || ctx.savedInfo?.lastMetAt) && !ctx.isSelf) {
    const metTag = tag("met", "met", "遇到过", "have-met", 60, "之前在 LeagueRift 记录中遇到过该玩家。悬停查看共同历史对局。");
    metTag.encounterInfo = ctx.encounterInfo;
    tags.push(metTag);
  }

  if (settings.showPrivacyTag && ctx.summoner?.privacy === "PRIVATE") {
    tags.push(tag(
      "privacy-private",
      "privacy-private",
      "生涯关闭",
      "privacy-private",
      70,
      "该玩家已隐藏生涯，部分资料和观战能力可能受限。",
    ));
  }

  if (settings.showWinningStreakTag && summary && summary.winningStreak >= 3) {
    tags.push(tag("winning-streak", "winning-streak", `${summary.winningStreak} 连胜`, "winning-streak", 80));
  }

  if (settings.showLosingStreakTag && summary && summary.losingStreak >= 3) {
    tags.push(tag("losing-streak", "losing-streak", `${summary.losingStreak} 连败`, "losing-streak", 90));
  }

  if (settings.showGreatPerformanceTag && score) {
    if (score.extraordinary) {
      tags.push(tag("akari-loved-extra", "akari-loved", "通天代", "akari-loved", 100, `综合评分 ${trim1(score.total)}`));
    } else if (score.outstanding) {
      tags.push(tag("akari-loved", "akari-loved", "优异", "akari-loved", 100, `综合评分 ${trim1(score.total)}`));
    }
  }

  if (settings.showSuspiciousFlashPositionTag && summary && summary.flashOnD > 0 && summary.flashOnF > 0) {
    tags.push(tag(
      "suspicious-flash",
      "suspicious-flash",
      "闪现异位",
      "sus-flash",
      110,
      `近期闪现位置不固定：D ${summary.flashOnD} 次，F ${summary.flashOnF} 次。`,
    ));
  }

  if (settings.showEasyGankTag && summary && ctx.position !== "JUNGLE") {
    const gankTag = buildEasyGankTag(summary);
    if (gankTag) tags.push(gankTag);
  }

  if (settings.showSoloKillsTag && summary?.avgSoloKills) {
    tags.push(tag("solo-kills", "solo-kills", `${trim1(summary.avgSoloKills)} 单杀`, "too-many-solo-kills", 130));
  }

  if (settings.showAverageTeamDamageTag && summary?.avgChampionDamagePercentageOfTeam != null) {
    tags.push(tag("team-damage-share", "team-damage-share", `伤害 ${percent0(summary.avgChampionDamagePercentageOfTeam)}`, "team-damage-share", 140));
  }

  if (settings.showAverageTeamDamageTakenTag && summary?.avgDamageTakenPercentageOfTeam != null) {
    tags.push(tag("team-damage-taken-share", "team-damage-taken-share", `承伤 ${percent0(summary.avgDamageTakenPercentageOfTeam)}`, "team-damage-taken-share", 150));
  }

  if (settings.showAverageTeamGoldTag && summary?.avgGoldPercentageOfTeam != null) {
    tags.push(tag("team-gold-share", "team-gold-share", `经济 ${percent0(summary.avgGoldPercentageOfTeam)}`, "team-gold-share", 160));
  }

  if (settings.showAverageCsPerMinuteTag && summary?.avgCsPerMinute != null) {
    tags.push(tag(
      "cs-per-minute",
      "cs-per-minute",
      `${trim1(summary.avgCsPerMinute)} 分均补刀`,
      "cs-per-minute",
      165,
      `基于近期有有效对局时长的战绩计算，平均每分钟补刀 ${summary.avgCsPerMinute.toFixed(2)}。`,
    ));
  }

  if (settings.showAverageDamageGoldEfficiencyTag && summary?.avgDamageGoldEfficiency != null) {
    tags.push(tag("damage-gold-efficiency", "damage-gold-efficiency", `伤转率 ${percent0(summary.avgDamageGoldEfficiency)}`, "damage-gold-efficiency", 170));
  }

  if (settings.showAverageEnemyMissingPingsTag && summary?.avgEnemyMissingPings != null) {
    tags.push(tag("enemy-missing-pings", "enemy-missing-pings", `问号 ${trim1(summary.avgEnemyMissingPings)} 次`, "enemy-missing-pings", 180));
  }

  if (settings.showAverageVisionScoreTag && summary?.avgVisionScore != null) {
    tags.push(tag("vision-score", "vision-score", `视野分 ${trim1(summary.avgVisionScore)}`, "vision-score", 190));
  }

  if (settings.showAverageKillDamageEfficiencyTag && summary?.avgKillDamageEfficiency != null) {
    const efficiency = summary.avgKillDamageEfficiency;
    if (efficiency > 1.35 || efficiency < 0.65) {
      const high = efficiency > 1.35;
      tags.push(tag(
        "kill-damage-efficiency",
        "kill-damage-efficiency",
        high ? "击杀效率高" : "击杀效率低",
        high ? "kill-damage-efficiency-high" : "kill-damage-efficiency-low",
        185,
        `近期击杀伤害效率 ${efficiency.toFixed(2)}：以每千点英雄伤害带来的击杀与助攻贡献计算。`,
      ));
    }
  }

  if (settings.showAkariScoreTag && score) {
    tags.push(tag("akari-score", "akari-score", `评分 ${trim1(score.total)}`, "akari-score", 200));
  }

  const explanations: Partial<Record<PlayerCardTagType, string>> = {
    self: "当前连接的本机玩家。",
    premade: "基于近期共同对局推断的小队，不能证明当前正在组队。",
    "winning-streak": "从最近一场开始连续获胜的场数，遇首场失利即止。",
    "losing-streak": "从最近一场开始连续失利的场数，遇首场获胜即止。",
    "solo-kills": "完整时间线中击杀者为该玩家且助攻数组明确为空的场均击杀次数；助攻缺失不算单杀。",
    "team-damage-share": "玩家近期场均英雄伤害 / 本局队友近期场均英雄伤害之和。",
    "team-damage-taken-share": "有效详情内玩家承受伤害之和 / 同场全队承受伤害之和；全队字段完整才计入。",
    "team-gold-share": "玩家近期场均金币 / 本局队友近期场均金币之和。",
    "damage-gold-efficiency": "玩家近期场均英雄伤害 / 场均金币。",
    "enemy-missing-pings": "仅统计提供敌方消失信号计数的战绩，取场均值。",
    "vision-score": "仅统计提供视野得分的战绩，取场均值。",
    "akari-score": "基于近期KDA、参团、伤害、经济、补刀与胜率的综合评分。",
    "akari-loved": "基于近期综合评分判定的表现标签。",
    "cs-per-minute": "分母仅计提供有效时长的战绩，总补刀 / 总分钟数。",
    "kill-damage-efficiency": "使用近期场均击杀、助攻及英雄伤害计算，阈值高于1.35或低于0.65时显示。",
    "suspicious-flash": "仅计携带闪现的记录，D/F表示召唤师技能栏位。",
  };
  for (const item of tags) {
    const explanation = explanations[item.type];
    if (explanation) {
      const count = summary?.metricSampleCounts?.[item.type] ?? (item.type === "suspicious-flash" && summary ? summary.flashOnD + summary.flashOnF : summary?.count);
      item.tooltip = [item.tooltip, explanation, count != null && !["self", "premade"].includes(item.type) ? `统计样本：${count} 场。` : ""].filter(Boolean).join(" ");
    }
  }
  return tags.sort((left, right) => left.order - right.order);
}

export function buildPlayerStatsSummary({
  stats,
  teamDamageTotal,
  teamGoldTotal,
}: {
  stats?: CurrentGamePlayerStats;
  teamDamageTotal?: number;
  teamGoldTotal?: number;
}): PlayerStatsSummaryVM | null {
  if (!stats) return null;
  let winningStreak = 0;
  let losingStreak = 0;
  for (const match of stats.recent) {
    if (match.win && losingStreak === 0) winningStreak += 1;
    if (!match.win && winningStreak === 0) losingStreak += 1;
    if ((match.win && losingStreak > 0) || (!match.win && winningStreak > 0)) break;
  }
  const flashOnD = stats.recent.filter((match) => match.spellIds?.[0] === 4).length;
  const flashOnF = stats.recent.filter((match) => match.spellIds?.[1] === 4).length;
  const extraRecent = stats.recent as Array<{ visionScore?: number; enemyMissingPings?: number }>;
  const visionScores = extraRecent.map((match) => match.visionScore).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const enemyMissingPings = extraRecent.map((match) => match.enemyMissingPings).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const durationMatches = stats.recent.filter((match) => (match.durationSeconds ?? 0) > 0 && Number.isFinite(match.durationSeconds) && typeof match.creepScore === "number" && Number.isFinite(match.creepScore));
  const totalDurationSeconds = durationMatches.reduce((sum, match) => sum + (match.durationSeconds ?? 0), 0);
  const totalCreepScore = durationMatches.reduce((sum, match) => sum + (match.creepScore ?? 0), 0);
  return {
    count: stats.games,
    wins: stats.wins,
    losses: stats.losses,
    winRate: stats.winRate,
    winningStreak,
    losingStreak,
    flashOnD,
    flashOnF,
    metricSampleCounts: { "cs-per-minute": durationMatches.length, "vision-score": visionScores.length, "enemy-missing-pings": enemyMissingPings.length },
    avgCsPerMinute: totalDurationSeconds > 0 ? totalCreepScore / (totalDurationSeconds / 60) : null,
    avgKillDamageEfficiency: stats.averageDamage > 0
      ? (stats.averageKills + stats.averageAssists) * 1_000 / stats.averageDamage
      : null,
    avgChampionDamagePercentageOfTeam: teamDamageTotal ? stats.averageDamage / teamDamageTotal : null,
    avgDamageTakenPercentageOfTeam: null,
    avgGoldPercentageOfTeam: teamGoldTotal ? stats.averageGold / teamGoldTotal : null,
    avgDamageGoldEfficiency: stats.averageGold ? stats.averageDamage / stats.averageGold : null,
    avgEnemyMissingPings: enemyMissingPings.length
      ? enemyMissingPings.reduce((sum, value) => sum + value, 0) / enemyMissingPings.length
      : null,
    avgVisionScore: visionScores.length
      ? visionScores.reduce((sum, value) => sum + value, 0) / visionScores.length
      : null,
  };
}
