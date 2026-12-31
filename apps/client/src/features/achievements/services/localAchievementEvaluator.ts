import {
  evaluateAchievementSnapshot,
  type AchievementMetricKey,
  type AchievementSnapshot,
} from "@leaguerift/domain/achievements";
import type { RecentMatch } from "@leaguerift/game-bridge";
import type { SavedPlayerRecord } from "../../saved-players/savedPlayersApi";

/** 本地成就结算输入数据 */
export interface LocalAchievementInput {
  matches: readonly RecentMatch[];
  selfPuuid?: string;
  championCount?: number;
  soloRankedGames?: number;
  savedPlayers?: readonly SavedPlayerRecord[];
  automationEnabledCount?: number;
  /** 云端平台统计计数（免费版传 includeCloud=false 时自动忽略） */
  soloDuelCount?: number;
  tournamentCount?: number;
  friendsCount?: number;
  voiceCount?: number;
  includeCloud?: boolean;
}

const NEGATIVE_TAG_RE = /(黑|坑|演|挂机|送|菜|喷|避雷|拉黑|仇|摆烂|逆天|恶心|差|坏|sb|nt|toxic|avoid|bad|int)/i;
const POSITIVE_TAG_RE = /(红|神|大腿|好|带飞|强|稳|赞|绝活|mvp|carry|good|nice|pro)/i;
const STANDARD_POSITIONS = new Set(["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"]);

function normalizePuuid(value?: string): string {
  return (value ?? "").trim().toLowerCase();
}

function normalizePosition(position?: string): string {
  const upper = (position ?? "").trim().toUpperCase();
  if (upper === "MID") return "MIDDLE";
  if (upper === "ADC" || upper === "BOT") return "BOTTOM";
  if (upper === "SUP" || upper === "SUPPORT") return "UTILITY";
  return STANDARD_POSITIONS.has(upper) ? upper : "";
}

function normalizeRatePercent(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value <= 1 ? value * 100 : value;
}

function toTimestampMs(startedAt: number): number {
  if (!Number.isFinite(startedAt) || startedAt <= 0) return 0;
  return startedAt > 10_000_000_000 ? startedAt : startedAt * 1_000;
}

/** 识别小本本标记偏向：红榜正能量 / 负面避雷 / 中性备注 */
export function classifySavedPlayerTag(tagText: string): "negative" | "positive" | "neutral" {
  const text = tagText.trim();
  if (!text) return "neutral";
  if (NEGATIVE_TAG_RE.test(text)) return "negative";
  if (POSITIVE_TAG_RE.test(text)) return "positive";
  return "neutral";
}

/** 过滤重开、中止与人机/训练模式，并按 gameId 去重后按时间正序排列 */
export function filterValidAchievementMatches(matches: readonly RecentMatch[]): RecentMatch[] {
  const seen = new Set<string>();
  const valid: RecentMatch[] = [];
  for (const match of matches) {
    if (!match?.gameId || seen.has(match.gameId)) continue;
    if (match.winResult === "remake" || match.winResult === "abort") continue;
    if (match.queueCategory === "bot" || match.queueCategory === "practice") continue;
    seen.add(match.gameId);
    valid.push(match);
  }
  return valid.sort((a, b) => toTimestampMs(a.startedAt) - toTimestampMs(b.startedAt));
}

/** 提取全部本地及可选云端成就指标 */
export function collectAchievementMetrics(
  input: LocalAchievementInput,
): Partial<Record<AchievementMetricKey, number>> {
  const validMatches = filterValidAchievementMatches(input.matches);
  const selfKey = normalizePuuid(input.selfPuuid);
  const savedPlayers = input.savedPlayers ?? [];

  const savedTagKindByPuuid = new Map<string, "negative" | "positive" | "neutral">();
  for (const record of savedPlayers) {
    const key = normalizePuuid(record.targetPuuid);
    if (!key) continue;
    savedTagKindByPuuid.set(key, classifySavedPlayerTag(record.tagText));
  }

  const roleGames = new Map<string, number>();
  const wonRoles = new Set<string>();
  const championStats = new Map<number, { games: number; wins: number }>();

  let longestWinStreak = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;
  let highScoreGames = 0;
  let zeroDeathWins = 0;
  let visionMasterGames = 0;
  let soloKillGames = 0;
  let multiKillHighlights = 0;
  let lateNightWins = 0;
  let tiltRecoveryWins = 0;
  let blacklistRevengeWins = 0;
  let redlistAllyWins = 0;
  let rivalryConsecutiveEncounters = 0;

  let prevAllyKeys = new Set<string>();
  let prevEnemyKeys = new Set<string>();

  for (const match of validMatches) {
    const position = normalizePosition(match.teamPosition);
    if (position) {
      roleGames.set(position, (roleGames.get(position) ?? 0) + 1);
      if (match.win) wonRoles.add(position);
    }

    if (match.championId > 0) {
      const stat = championStats.get(match.championId) ?? { games: 0, wins: 0 };
      stat.games += 1;
      if (match.win) stat.wins += 1;
      championStats.set(match.championId, stat);
    }

    const kda = (match.kills + match.assists) / Math.max(1, match.deaths);
    const kp = normalizeRatePercent(match.killParticipation);
    const dmgShare = normalizeRatePercent(match.damageShare);
    const tags = match.highlightTags ?? [];
    const hasTopCarryTag = tags.some((tag) =>
      tag.kind === "damage-best" || tag.kind === "kp-best" || tag.kind === "kills-best",
    );

    if (match.win) {
      currentWinStreak += 1;
      if (currentWinStreak > longestWinStreak) longestWinStreak = currentWinStreak;

      if (currentLossStreak >= 3 && (kda >= 3 || hasTopCarryTag)) {
        tiltRecoveryWins += 1;
      }
      currentLossStreak = 0;

      if (kda >= 4 && (kp >= 55 || dmgShare >= 25 || hasTopCarryTag)) {
        highScoreGames += 1;
      }
      if (match.deaths === 0 && match.kills + match.assists >= 5) {
        zeroDeathWins += 1;
      }

      const ts = toTimestampMs(match.startedAt);
      if (ts > 0) {
        const hour = new Date(ts).getHours();
        if (hour >= 1 && hour < 5) {
          lateNightWins += 1;
        }
      }
    } else {
      currentWinStreak = 0;
      currentLossStreak += 1;
    }

    if (match.visionScore >= 35) {
      visionMasterGames += 1;
    }
    if ((match.soloKills ?? 0) >= 2 || tags.some((tag) => tag.kind === "solo")) {
      soloKillGames += 1;
    }
    for (const tag of tags) {
      if (tag.kind === "triple" || tag.kind === "quadra" || tag.kind === "penta") {
        multiKillHighlights += Math.max(1, tag.count ?? 1);
      }
    }

    // 统计小本本复仇清算、红榜福星与连续两局冤家路窄
    const allyKeys = new Set<string>();
    const enemyKeys = new Set<string>();
    for (const player of match.allyRoster ?? []) {
      const key = normalizePuuid(player.puuid);
      if (key && key !== selfKey) allyKeys.add(key);
    }
    for (const player of match.enemyRoster ?? []) {
      const key = normalizePuuid(player.puuid);
      if (key && key !== selfKey) enemyKeys.add(key);
    }

    if (match.win && savedTagKindByPuuid.size > 0) {
      let hitEnemyRevenge = false;
      for (const enemyKey of enemyKeys) {
        const kind = savedTagKindByPuuid.get(enemyKey);
        if (kind === "negative" || kind === "neutral") {
          hitEnemyRevenge = true;
          break;
        }
      }
      if (hitEnemyRevenge) blacklistRevengeWins += 1;

      let hitRedAlly = false;
      for (const allyKey of allyKeys) {
        if (savedTagKindByPuuid.get(allyKey) === "positive") {
          hitRedAlly = true;
          break;
        }
      }
      if (hitRedAlly) redlistAllyWins += 1;
    }

    if (prevAllyKeys.size > 0 || prevEnemyKeys.size > 0) {
      let crossedSides = false;
      for (const key of allyKeys) {
        if (prevEnemyKeys.has(key)) {
          crossedSides = true;
          break;
        }
      }
      if (!crossedSides) {
        for (const key of enemyKeys) {
          if (prevAllyKeys.has(key)) {
            crossedSides = true;
            break;
          }
        }
      }
      if (crossedSides) rivalryConsecutiveEncounters += 1;
    }

    prevAllyKeys = allyKeys;
    prevEnemyKeys = enemyKeys;
  }

  let topRoleGames = 0;
  for (const count of roleGames.values()) {
    if (count > topRoleGames) topRoleGames = count;
  }

  let otpBestChampionGames = 0;
  for (const stat of championStats.values()) {
    const winRate = stat.games > 0 ? stat.wins / stat.games : 0;
    if ((stat.games >= 5 && winRate >= 0.55) || (stat.games < 5 && stat.wins >= 2)) {
      if (stat.games > otpBestChampionGames) otpBestChampionGames = stat.games;
    }
  }

  const derivedSoloRanked = validMatches.filter((item) => item.queueId === 420).length;
  const championPoolCount = Math.max(championStats.size, input.championCount ?? 0);
  const soloQueueGames = Math.max(derivedSoloRanked, input.soloRankedGames ?? 0);

  return {
    valid_matches: validMatches.length,
    top_role_games: topRoleGames,
    longest_win_streak: longestWinStreak,
    champion_pool_count: championPoolCount,
    solo_queue_games: soloQueueGames,
    high_score_games: highScoreGames,
    zero_death_wins: zeroDeathWins,
    vision_master_games: visionMasterGames,
    solo_kill_games: soloKillGames,
    multi_kill_highlights: multiKillHighlights,
    all_roles_wins: wonRoles.size,
    otp_best_champion_games: otpBestChampionGames,
    late_night_wins: lateNightWins,
    tilt_recovery_wins: tiltRecoveryWins,
    blacklist_revenge_wins: blacklistRevengeWins,
    redlist_ally_wins: redlistAllyWins,
    rivalry_consecutive_encounters: rivalryConsecutiveEncounters,
    saved_players_count: savedPlayers.length,
    automation_enabled_count: Math.max(0, input.automationEnabledCount ?? 0),
    solo_duel_invites: Math.max(0, input.soloDuelCount ?? 0),
    tournament_participations: Math.max(0, input.tournamentCount ?? 0),
    friends_count: Math.max(0, input.friendsCount ?? 0),
    voice_sessions_count: Math.max(0, input.voiceCount ?? 0),
  };
}

/** 结合本机与可选云端计数生成完整 LeagueRift 成就快照 */
export function buildLocalAchievementSnapshot(input: LocalAchievementInput): AchievementSnapshot {
  const metrics = collectAchievementMetrics(input);
  return evaluateAchievementSnapshot(metrics, { includeCloud: input.includeCloud ?? true });
}
