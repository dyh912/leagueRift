/** LeagueRift 专属成就系统共享领域契约（青铜阶至王阶 7 阶宝石、6 大赛道与佩戴槽位模型） */

/** 7 阶成就段位枚举（按低到高递增） */
export type AchievementTierId =
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "diamond"
  | "master"
  | "king";

/** 6 大 LeagueRift 专属成就赛道标识 */
export type AchievementCategoryId =
  | "rift_battle"
  | "solo_duel"
  | "tournament"
  | "social_voice"
  | "geek_ai"
  | "hunter_secret";

/** 成就数据归属（本机通用或 Pro 云端专属） */
export type AchievementScope = "local" | "cloud";

/** 单个阶位的全局视觉与权益元数据 */
export interface AchievementTierMeta {
  id: AchievementTierId;
  order: number;
  name: string;
  englishName: string;
  /** 总成就点数门槛（达到即晋升该阶位） */
  minTotalPoints: number;
  /** 下一阶位点数（王阶为 null） */
  nextTotalPoints: number | null;
  /** 解锁可佩戴精选勋章槽位数 */
  maxEquippedBadges: 1 | 2 | 3;
  /** 阶位默认称号 */
  defaultTitle: string;
  /** 切面与铝箔特效简述 */
  gemStyleLabel: string;
  /** 阶位核心强调色 */
  accentHex: string;
  /** 阶位光晕 RGBA */
  glowRgba: string;
  /** 解锁权益说明 */
  unlockPerk: string;
}

/** 单条成就 7 阶阈值阶梯 */
export interface AchievementTierStep {
  tier: AchievementTierId;
  threshold: number;
  points: number;
}

/** 成就赛道定义 */
export interface AchievementCategoryMeta {
  id: AchievementCategoryId;
  name: string;
  subtitle: string;
  description: string;
  accentHex: string;
  scope: AchievementScope;
}

/** 成就指标键（由本地结算器或云端服务映射真实数值） */
export type AchievementMetricKey =
  | "valid_matches"
  | "top_role_games"
  | "longest_win_streak"
  | "champion_pool_count"
  | "solo_queue_games"
  | "high_score_games"
  | "zero_death_wins"
  | "vision_master_games"
  | "solo_kill_games"
  | "multi_kill_highlights"
  | "all_roles_wins"
  | "otp_best_champion_games"
  | "late_night_wins"
  | "tilt_recovery_wins"
  | "blacklist_revenge_wins"
  | "redlist_ally_wins"
  | "rivalry_consecutive_encounters"
  | "saved_players_count"
  | "automation_enabled_count"
  | "solo_duel_invites"
  | "tournament_participations"
  | "friends_count"
  | "voice_sessions_count";

/** 单条成就静态元数据 */
export interface AchievementDefinition {
  id: string;
  category: AchievementCategoryId;
  title: string;
  description: string;
  unit: string;
  metricKey: AchievementMetricKey;
  scope: AchievementScope;
  /** 达成该成就时可解锁的专属称号 */
  rewardTitle: string;
  /** 是否为隐藏彩蛋成就（未解锁前展示神秘提示） */
  hidden?: boolean;
  /** 隐藏成就未解锁前的神秘线索 */
  hiddenHint?: string;
  /** 7 阶递进门槛与对应点数奖励（累计或按最高已达阶位计分） */
  steps: readonly AchievementTierStep[];
}

/** 单条成就实时结算状态 */
export interface EvaluatedAchievement {
  definition: AchievementDefinition;
  currentValue: number;
  /** 当前已达到的最高阶位，未达青铜门槛时为 null */
  unlockedTier: AchievementTierId | null;
  /** 下一个目标阶位，已满级王阶时为 null */
  nextTier: AchievementTierId | null;
  /** 当前目标阈值 */
  nextThreshold: number;
  /** 当前阶段进度百分比（0-100） */
  progressPercent: number;
  /** 本成就已贡献点数 */
  earnedPoints: number;
  /** 是否已至少解锁青铜阶 */
  unlocked: boolean;
  /** 是否已达到王阶满级 */
  maxed: boolean;
}

/** 玩家本地/云端成就佩戴配置 */
export interface AchievementLoadout {
  /** 是否在头像正下方显示无边框铝箔主宝石 */
  showAvatarGem: boolean;
  /** 精选佩戴的成就 ID 列表（最多 3 枚，受当前阶位槽位数限制） */
  equippedBadgeIds: string[];
  /** 当前选用的展示称号（为空时回退至当前阶位默认称号） */
  equippedTitle: string | null;
}

/** 玩家完整成就快照 */
export interface AchievementSnapshot {
  totalPoints: number;
  tier: AchievementTierMeta;
  nextTier: AchievementTierMeta | null;
  tierProgressPercent: number;
  unlockedCount: number;
  totalCount: number;
  /** 各阶位已达成的单品成就数量统计 */
  tierCounts: Record<AchievementTierId, number>;
  items: EvaluatedAchievement[];
  /** 当前可用称号列表 */
  unlockedTitles: string[];
}

/** 王阶全服唯一编号榜上限（前 100 名） */
export const KING_LEADERBOARD_MAX_RANK = 100;

/** 对外公开展示的简化勋章项（用于好友/语音/Solo/赛事悬浮与名片） */
export interface PublicEquippedBadge {
  id: string;
  title: string;
  tier: AchievementTierId;
}

/** 他人公开成就佩戴资料（批量拉取，零 N+1） */
export interface PublicAchievementProfile {
  userId: string;
  totalPoints: number;
  tier: AchievementTierId;
  tierName: string;
  showAvatarGem: boolean;
  equippedTitle: string;
  equippedBadges: PublicEquippedBadge[];
  /** 仅达到王阶且位于全服前 100 名时颁发唯一编号（1..100） */
  kingRank: number | null;
}

/** 全服成就 / 王阶荣耀榜条目 */
export interface AchievementLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  leagueRiftId?: string;
  avatarUrl?: string;
  totalPoints: number;
  tier: AchievementTierId;
  tierName: string;
  equippedTitle: string;
  equippedBadges: PublicEquippedBadge[];
  kingRank: number | null;
}

/** 本机向云端同步的本地赛道指标快照（服务端自动核验范围并合并权威云端指标） */
export interface AchievementLocalSyncPayload {
  metrics: Partial<Record<AchievementMetricKey, number>>;
}

/** 云端成就摘要响应（含全服稀有度与王阶编号） */
export interface CloudAchievementSummary {
  snapshot: AchievementSnapshot;
  loadout: AchievementLoadout;
  kingRank: number | null;
  /** 各单品成就全服解锁占比（百分比 0.1 ~ 100） */
  rarityByAchievementId: Record<string, number>;
  syncedAt: string;
}

/** 格式化王阶全服唯一编号（如 #007） */
export function formatKingRankCode(kingRank: number | null | undefined): string {
  if (!kingRank || !Number.isFinite(kingRank) || kingRank < 1) return "";
  return `#${String(Math.floor(kingRank)).padStart(3, "0")}`;
}

/** 7 阶有序表（青铜阶 → 王阶） */
export const ACHIEVEMENT_TIERS: readonly AchievementTierMeta[] = [
  {
    id: "bronze",
    order: 0,
    name: "青铜阶",
    englishName: "BRONZE",
    minTotalPoints: 0,
    nextTotalPoints: 600,
    maxEquippedBadges: 1,
    defaultTitle: "裂谷新锋",
    gemStyleLabel: "四面菱切原矿晶 · 哑光暖铜铝箔微扫",
    accentHex: "#d98a4e",
    glowRgba: "rgba(217, 138, 78, 0.44)",
    unlockPerk: "解锁头像下青铜无框宝石与 1 个精选勋章槽位",
  },
  {
    id: "silver",
    order: 1,
    name: "白银阶",
    englishName: "SILVER",
    minTotalPoints: 600,
    nextTotalPoints: 1500,
    maxEquippedBadges: 1,
    defaultTitle: "银翼行者",
    gemStyleLabel: "六面盾切冰银晶 · 冷钢液态铝箔斜扫",
    accentHex: "#cbd5e1",
    glowRgba: "rgba(203, 213, 225, 0.5)",
    unlockPerk: "解锁白银冷钢铝箔扫光与成就总览光环",
  },
  {
    id: "gold",
    order: 2,
    name: "黄金阶",
    englishName: "GOLD",
    minTotalPoints: 1500,
    nextTotalPoints: 2800,
    maxEquippedBadges: 2,
    defaultTitle: "辉金执旗人",
    gemStyleLabel: "八面长钻鎏金晶 · 双道暖金箔流光",
    accentHex: "#facc15",
    glowRgba: "rgba(250, 204, 21, 0.54)",
    unlockPerk: "解锁第 2 枚勋章佩戴槽与黄金双带流光特效",
  },
  {
    id: "platinum",
    order: 3,
    name: "铂金阶",
    englishName: "PLATINUM",
    minTotalPoints: 2800,
    nextTotalPoints: 4600,
    maxEquippedBadges: 2,
    defaultTitle: "碧晶战术家",
    gemStyleLabel: "飞翼尖棱翠青晶 · 冰青铝箔虹彩干涉",
    accentHex: "#2dd4bf",
    glowRgba: "rgba(45, 212, 191, 0.58)",
    unlockPerk: "解锁飞翼翠晶形态与冰青虹彩薄膜干涉光",
  },
  {
    id: "diamond",
    order: 4,
    name: "钻石阶",
    englishName: "DIAMOND",
    minTotalPoints: 4600,
    nextTotalPoints: 7000,
    maxEquippedBadges: 3,
    defaultTitle: "星钻裂谷使",
    gemStyleLabel: "十二面星切蓝紫钻 · 高反差全息火彩",
    accentHex: "#60a5fa",
    glowRgba: "rgba(96, 165, 250, 0.66)",
    unlockPerk: "解锁全部 3 枚勋章佩戴槽与星钻全息铝箔火彩",
  },
  {
    id: "master",
    order: 5,
    name: "大师阶",
    englishName: "MASTER",
    minTotalPoints: 7000,
    nextTotalPoints: 10000,
    maxEquippedBadges: 3,
    defaultTitle: "秘奥大宗师",
    gemStyleLabel: "纯晶皇冠绯紫簇 · 双色铝箔波纹与碎晶屑",
    accentHex: "#d946ef",
    glowRgba: "rgba(217, 70, 239, 0.72)",
    unlockPerk: "解锁纯晶皇冠形态、浮游碎晶屑与秘奥全息流光",
  },
  {
    id: "king",
    order: 6,
    name: "王阶",
    englishName: "RIFT KING",
    minTotalPoints: 10000,
    nextTotalPoints: null,
    maxEquippedBadges: 3,
    defaultTitle: "裂谷至高王",
    gemStyleLabel: "十二芒星曜圣晶 · 满配 Rex 虹彩铝箔镭射",
    accentHex: "#fbbf24",
    glowRgba: "rgba(251, 191, 36, 0.84)",
    unlockPerk: "解锁至高王阶虹彩星芒圣晶、全光谱镭射与星尘光晕",
  },
];

/** 6 大 LeagueRift 专属成就赛道表 */
export const ACHIEVEMENT_CATEGORIES: readonly AchievementCategoryMeta[] = [
  {
    id: "rift_battle",
    name: "峡谷千锤",
    subtitle: "本机战绩与实战表现",
    description: "基于本机战绩明细、分路胜场、高光评分与英雄池深度实时结算。",
    accentHex: "#38bdf8",
    scope: "local",
  },
  {
    id: "hunter_secret",
    name: "裂谷猎手",
    subtitle: "小本本 / 偶遇 / 隐藏彩蛋",
    description: "联动 LeagueRift 玩家标记小本本与历史偶遇记录，记录复仇清算与高能彩蛋。",
    accentHex: "#fb923c",
    scope: "local",
  },
  {
    id: "geek_ai",
    name: "智囊极客",
    subtitle: "自动化与对局效率",
    description: "专属于 LeagueRift 辅助工作流与极客玩家的平台特色成就。",
    accentHex: "#a855f7",
    scope: "local",
  },
  {
    id: "solo_duel",
    name: "裂谷决斗",
    subtitle: "1v1 召唤师峡谷 Solo",
    description: "专属于平台好友 Solo 约战与 BP 心理博弈的决斗荣誉赛道。",
    accentHex: "#f43f5e",
    scope: "cloud",
  },
  {
    id: "tournament",
    name: "赛事统帅",
    subtitle: "自定义 5v5 与全局 BP",
    description: "记录你在 LeagueRift 比赛中心、模拟房编排与系列赛中的指挥荣誉。",
    accentHex: "#f59e0b",
    scope: "cloud",
  },
  {
    id: "social_voice",
    name: "裂谷羁绊",
    subtitle: "好友 / 语音房 / 开黑",
    description: "将平台好友互动、开黑车队与语音麦序沉淀为专属纪念勋章。",
    accentHex: "#2dd4bf",
    scope: "cloud",
  },
];

function makeSteps(thresholds: readonly [number, number, number, number, number, number, number], basePoints = 50): readonly AchievementTierStep[] {
  const tiers: readonly AchievementTierId[] = ["bronze", "silver", "gold", "platinum", "diamond", "master", "king"];
  const multipliers = [1, 2, 3.5, 5.5, 8.5, 12.5, 18];
  return tiers.map((tier, index) => ({
    tier,
    threshold: thresholds[index]!,
    points: Math.round(basePoints * multipliers[index]!),
  }));
}

/** 初始核心成就目录（涵盖原有 5 枚成长徽章升级版 + LeagueRift 平台专属高趣味成就） */
export const ACHIEVEMENT_DEFINITIONS: readonly AchievementDefinition[] = [
  {
    id: "rift_main_role",
    category: "rift_battle",
    title: "主位置历练",
    description: "在最擅长的主位置累计完成对局场次",
    unit: "场",
    metricKey: "top_role_games",
    scope: "local",
    rewardTitle: "分路守护者",
    steps: makeSteps([5, 15, 35, 65, 100, 180, 300], 45),
  },
  {
    id: "rift_win_streak",
    category: "rift_battle",
    title: "连胜推土机",
    description: "在有效战绩记录中达成的最高连胜场次",
    unit: "连胜",
    metricKey: "longest_win_streak",
    scope: "local",
    rewardTitle: "势不可挡",
    steps: makeSteps([2, 4, 6, 8, 10, 14, 18], 55),
  },
  {
    id: "rift_champion_ocean",
    category: "rift_battle",
    title: "全能召唤师",
    description: "在近期对局中点亮的不同英雄徽章数量",
    unit: "个",
    metricKey: "champion_pool_count",
    scope: "local",
    rewardTitle: "万象英雄海",
    steps: makeSteps([5, 12, 20, 30, 45, 70, 100], 50),
  },
  {
    id: "rift_solo_ranked_grind",
    category: "rift_battle",
    title: "单双排铁人",
    description: "当前赛季单双排累计完成对局场次",
    unit: "场",
    metricKey: "solo_queue_games",
    scope: "local",
    rewardTitle: "排位孤勇者",
    steps: makeSteps([10, 30, 60, 100, 180, 300, 500], 50),
  },
  {
    id: "rift_carry_machine",
    category: "rift_battle",
    title: "高光收割机",
    description: "打出高 KDA 且高参团率或输出压制的统治级胜局",
    unit: "场",
    metricKey: "high_score_games",
    scope: "local",
    rewardTitle: "数据统治者",
    steps: makeSteps([2, 5, 12, 25, 45, 80, 150], 60),
  },
  {
    id: "rift_zero_death_ghost",
    category: "rift_battle",
    title: "无伤幽灵",
    description: "全场 0 死亡且积极参团并赢得对局胜利",
    unit: "场",
    metricKey: "zero_death_wins",
    scope: "local",
    rewardTitle: "完美无瑕",
    steps: makeSteps([1, 3, 6, 12, 20, 35, 60], 55),
  },
  {
    id: "rift_all_lanes_master",
    category: "rift_battle",
    title: "全能摇摆人",
    description: "在五条不同分路均取得至少一场胜利的覆盖数",
    unit: "路",
    metricKey: "all_roles_wins",
    scope: "local",
    rewardTitle: "补位圣人",
    steps: makeSteps([1, 2, 3, 4, 5, 5, 5], 40),
  },
  {
    id: "rift_otp_craft",
    category: "rift_battle",
    title: "绝活哥认证",
    description: "单一主力英雄在有效对局中保持高胜率的累计场次",
    unit: "场",
    metricKey: "otp_best_champion_games",
    scope: "local",
    rewardTitle: "绝活本尊",
    steps: makeSteps([5, 12, 25, 45, 80, 140, 240], 55),
  },
  {
    id: "rift_solo_artist",
    category: "rift_battle",
    title: "对线单杀王",
    description: "单局达成 2 次及以上单杀或收获单杀高光标签的场次",
    unit: "场",
    metricKey: "solo_kill_games",
    scope: "local",
    rewardTitle: "单杀艺术家",
    steps: makeSteps([1, 4, 10, 20, 38, 65, 120], 50),
  },
  {
    id: "rift_multikill_legend",
    category: "rift_battle",
    title: "团战收割传说",
    description: "在战绩中收获三杀、四杀或五杀高光勋章的次数",
    unit: "次",
    metricKey: "multi_kill_highlights",
    scope: "local",
    rewardTitle: "五杀收割者",
    steps: makeSteps([1, 3, 7, 15, 30, 55, 100], 60),
  },
  {
    id: "rift_vision_beacon",
    category: "rift_battle",
    title: "视野灯塔",
    description: "单局视野得分达到 35 分以上的控图大师场次",
    unit: "场",
    metricKey: "vision_master_games",
    scope: "local",
    rewardTitle: "全图明眼",
    steps: makeSteps([2, 6, 14, 28, 50, 90, 160], 45),
  },
  {
    id: "hunter_blacklist_revenge",
    category: "hunter_secret",
    title: "小本本清算者",
    description: "在敌方阵容偶遇自己标记过的小本本玩家并亲手赢下复仇",
    unit: "次",
    metricKey: "blacklist_revenge_wins",
    scope: "local",
    rewardTitle: "小本本大法官",
    steps: makeSteps([1, 2, 4, 7, 12, 20, 35], 70),
  },
  {
    id: "hunter_redlist_karma",
    category: "hunter_secret",
    title: "红榜福星",
    description: "再次排到曾标记过的好队友在己方阵营并携手拿下胜利",
    unit: "次",
    metricKey: "redlist_ally_wins",
    scope: "local",
    rewardTitle: "福星搭档",
    steps: makeSteps([1, 2, 4, 8, 14, 24, 40], 60),
  },
  {
    id: "hunter_narrow_path",
    category: "hunter_secret",
    title: "冤家路窄",
    description: "连续两局排到同一名陌生路人，且分别处于敌我阵营",
    unit: "次",
    metricKey: "rivalry_consecutive_encounters",
    scope: "local",
    rewardTitle: "命运宿敌",
    steps: makeSteps([1, 2, 4, 7, 12, 20, 32], 60),
  },
  {
    id: "hunter_notebook_keeper",
    category: "hunter_secret",
    title: "峡谷档案官",
    description: "在 LeagueRift 玩家标记小本本中记录的召唤师档案数",
    unit: "人",
    metricKey: "saved_players_count",
    scope: "local",
    rewardTitle: "情报大师",
    steps: makeSteps([1, 5, 12, 25, 45, 80, 150], 45),
  },
  {
    id: "hunter_midnight_owl",
    category: "hunter_secret",
    title: "凌晨三点开黑党",
    description: "在深夜 01:00 至 05:00 依然奋战峡谷并拿下胜利的场次",
    unit: "场",
    metricKey: "late_night_wins",
    scope: "local",
    rewardTitle: "守夜战神",
    steps: makeSteps([1, 3, 8, 16, 30, 55, 100], 50),
  },
  {
    id: "hunter_tilt_proof",
    category: "hunter_secret",
    title: "钢丝心态王",
    description: "遭遇 3 连败以上后稳住心态，以高评分表现亲手终结连败",
    unit: "次",
    metricKey: "tilt_recovery_wins",
    scope: "local",
    rewardTitle: "钢铁意志",
    hidden: true,
    hiddenHint: "传闻在连败低谷中依然打出高光带队翻身的人，才能点亮这枚神秘晶石……",
    steps: makeSteps([1, 2, 4, 7, 12, 20, 35], 65),
  },
  {
    id: "geek_automation_pilot",
    category: "geek_ai",
    title: "自动化先手侠",
    description: "在 LeagueRift 启用对局自动化能力并稳定推进有效对局",
    unit: "项",
    metricKey: "automation_enabled_count",
    scope: "local",
    rewardTitle: "效率极客",
    steps: makeSteps([1, 2, 3, 4, 5, 6, 7], 45),
  },
  {
    id: "geek_match_archivist",
    category: "geek_ai",
    title: "裂谷数据收藏家",
    description: "在 LeagueRift 累计沉淀并分析过的有效对局总样本数",
    unit: "场",
    metricKey: "valid_matches",
    scope: "local",
    rewardTitle: "峡谷史官",
    steps: makeSteps([10, 25, 50, 100, 200, 400, 800], 45),
  },
  {
    id: "solo_duelist_honor",
    category: "solo_duel",
    title: "父子局终结者",
    description: "参与或发起 LeagueRift 召唤师峡谷 Solo 约战次数",
    unit: "场",
    metricKey: "solo_duel_invites",
    scope: "cloud",
    rewardTitle: "峡谷单挑王",
    steps: makeSteps([1, 3, 8, 16, 30, 60, 120], 65),
  },
  {
    id: "tournament_commander",
    category: "tournament",
    title: "团队指挥官",
    description: "加入或组织 LeagueRift 自定义赛事生态场次",
    unit: "届",
    metricKey: "tournament_participations",
    scope: "cloud",
    rewardTitle: "赛事统帅",
    steps: makeSteps([1, 2, 5, 10, 18, 30, 50], 70),
  },
  {
    id: "social_rift_bonds",
    category: "social_voice",
    title: "裂谷外交官",
    description: "在 LeagueRift 平台结交的开黑好友数量",
    unit: "人",
    metricKey: "friends_count",
    scope: "cloud",
    rewardTitle: "五排核心",
    steps: makeSteps([1, 3, 8, 15, 30, 55, 100], 50),
  },
  {
    id: "social_voice_squad",
    category: "social_voice",
    title: "语音车队领航员",
    description: "参与或发起平台语音房开黑联机邀请次数",
    unit: "次",
    metricKey: "voice_sessions_count",
    scope: "cloud",
    rewardTitle: "麦序指挥官",
    steps: makeSteps([1, 4, 10, 22, 45, 85, 150], 55),
  },
];

/** 按 ID 获取阶位元数据 */
export function getAchievementTierMeta(tierId: AchievementTierId): AchievementTierMeta {
  return ACHIEVEMENT_TIERS.find((item) => item.id === tierId) ?? ACHIEVEMENT_TIERS[0]!;
}

/** 按总成就点数计算当前所属阶位与下一阶位 */
export function resolveOverallTier(totalPoints: number): {
  tier: AchievementTierMeta;
  nextTier: AchievementTierMeta | null;
  progressPercent: number;
} {
  const safePoints = Math.max(0, Math.floor(totalPoints));
  let current = ACHIEVEMENT_TIERS[0]!;
  for (const candidate of ACHIEVEMENT_TIERS) {
    if (safePoints >= candidate.minTotalPoints) {
      current = candidate;
    }
  }
  const nextTier = ACHIEVEMENT_TIERS[current.order + 1] ?? null;
  if (!nextTier) {
    return { tier: current, nextTier: null, progressPercent: 100 };
  }
  const span = Math.max(1, nextTier.minTotalPoints - current.minTotalPoints);
  const progressPercent = Math.max(
    0,
    Math.min(100, Math.round(((safePoints - current.minTotalPoints) / span) * 100)),
  );
  return { tier: current, nextTier, progressPercent };
}

/** 根据实时指标字典评估单条成就状态 */
export function evaluateAchievementItem(
  definition: AchievementDefinition,
  rawValue: number,
): EvaluatedAchievement {
  const currentValue = Math.max(0, Math.floor(Number.isFinite(rawValue) ? rawValue : 0));
  let unlockedIndex = -1;
  for (let i = 0; i < definition.steps.length; i += 1) {
    if (currentValue >= definition.steps[i]!.threshold) {
      unlockedIndex = i;
    } else {
      break;
    }
  }
  const unlockedStep = unlockedIndex >= 0 ? definition.steps[unlockedIndex]! : null;
  const nextStep = definition.steps[unlockedIndex + 1] ?? null;
  const earnedPoints = unlockedStep ? unlockedStep.points : 0;
  const nextThreshold = nextStep ? nextStep.threshold : definition.steps[definition.steps.length - 1]!.threshold;

  let progressPercent = 100;
  if (nextStep) {
    const prevThreshold = unlockedStep ? unlockedStep.threshold : 0;
    const span = Math.max(1, nextStep.threshold - prevThreshold);
    progressPercent = Math.max(
      0,
      Math.min(100, Math.round(((currentValue - prevThreshold) / span) * 100)),
    );
  }

  return {
    definition,
    currentValue,
    unlockedTier: unlockedStep ? unlockedStep.tier : null,
    nextTier: nextStep ? nextStep.tier : null,
    nextThreshold,
    progressPercent,
    earnedPoints,
    unlocked: unlockedStep !== null,
    maxed: nextStep === null && unlockedStep !== null,
  };
}

/** 批量结算完整成就快照（免费版自动剔除云端赛道） */
export function evaluateAchievementSnapshot(
  metrics: Partial<Record<AchievementMetricKey, number>>,
  options: { includeCloud?: boolean } = {},
): AchievementSnapshot {
  const includeCloud = options.includeCloud ?? true;
  const definitions = includeCloud
    ? ACHIEVEMENT_DEFINITIONS
    : ACHIEVEMENT_DEFINITIONS.filter((item) => item.scope === "local");

  const items = definitions.map((definition) =>
    evaluateAchievementItem(definition, metrics[definition.metricKey] ?? 0),
  );

  const tierCounts: Record<AchievementTierId, number> = {
    bronze: 0,
    silver: 0,
    gold: 0,
    platinum: 0,
    diamond: 0,
    master: 0,
    king: 0,
  };

  let totalPoints = 0;
  let unlockedCount = 0;
  const unlockedTitlesSet = new Set<string>();

  for (const item of items) {
    totalPoints += item.earnedPoints;
    if (item.unlocked && item.unlockedTier) {
      unlockedCount += 1;
      tierCounts[item.unlockedTier] += 1;
      unlockedTitlesSet.add(item.definition.rewardTitle);
    }
  }

  const overall = resolveOverallTier(totalPoints);
  for (const tierMeta of ACHIEVEMENT_TIERS) {
    if (tierMeta.order <= overall.tier.order) {
      unlockedTitlesSet.add(tierMeta.defaultTitle);
    }
  }

  return {
    totalPoints,
    tier: overall.tier,
    nextTier: overall.nextTier,
    tierProgressPercent: overall.progressPercent,
    unlockedCount,
    totalCount: items.length,
    tierCounts,
    items,
    unlockedTitles: Array.from(unlockedTitlesSet),
  };
}

/** 规范化佩戴配置，确保勋章数不超过当前阶位槽位上限且已解锁 */
export function normalizeAchievementLoadout(
  loadout: Partial<AchievementLoadout> | null | undefined,
  snapshot: AchievementSnapshot,
): AchievementLoadout {
  const maxSlots = snapshot.tier.maxEquippedBadges;
  const unlockedIds = new Set(snapshot.items.filter((item) => item.unlocked).map((item) => item.definition.id));
  const rawBadges = Array.isArray(loadout?.equippedBadgeIds) ? loadout.equippedBadgeIds : [];
  const deduped: string[] = [];
  for (const id of rawBadges) {
    if (typeof id === "string" && unlockedIds.has(id) && !deduped.includes(id)) {
      deduped.push(id);
      if (deduped.length >= maxSlots) break;
    }
  }
  const rawTitle = typeof loadout?.equippedTitle === "string" ? loadout.equippedTitle.trim() : "";
  const equippedTitle = rawTitle && snapshot.unlockedTitles.includes(rawTitle) ? rawTitle : null;
  return {
    showAvatarGem: loadout?.showAvatarGem ?? true,
    equippedBadgeIds: deduped,
    equippedTitle,
  };
}
