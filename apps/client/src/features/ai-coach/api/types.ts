/** AI 教练支持的大模型预设提供方 */
export type CoachProviderPreset = "deepseek" | "openai" | "qwen" | "zhipu" | "ollama" | "custom";

/** AI 教练人格风格枚举 */
export type CoachPersona = "analyst" | "strict" | "encouraging";

/** 面向前端展示的 AI 教练脱敏配置 */
export interface AiCoachPublicConfig {
  providerPreset: CoachProviderPreset;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  persona: CoachPersona;
  timeoutSeconds: number;
  voiceCoachEnabled: boolean;
  voiceTtsEnabled: boolean;
  voiceRate: number;
  voiceVolume: number;
  livePollIntervalMs: number;
  cueObjectivesEnabled: boolean;
  cueCsPaceEnabled: boolean;
  cueDeathReviewEnabled: boolean;
  cueDeathUseLlm: boolean;
}

/** 更新 AI 教练配置的部分补丁对象 */
export interface AiCoachConfigPatch {
  providerPreset?: CoachProviderPreset;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  persona?: CoachPersona;
  timeoutSeconds?: number;
  voiceCoachEnabled?: boolean;
  voiceTtsEnabled?: boolean;
  voiceRate?: number;
  voiceVolume?: number;
  livePollIntervalMs?: number;
  cueObjectivesEnabled?: boolean;
  cueCsPaceEnabled?: boolean;
  cueDeathReviewEnabled?: boolean;
  cueDeathUseLlm?: boolean;
}

/** 单条实时语音教练提示条目 */
export interface CoachVoiceCue {
  id: string;
  category: string;
  priority: string;
  gameTimeSeconds: number;
  timeLabel: string;
  text: string;
  source: string;
  createdAt: number;
}

/** 实时语音教练轮询与连接运行态 */
export interface LiveCoachStatus {
  polling: boolean;
  gameflowPhase: string;
  liveConnected: boolean;
  lastGameTimeLabel: string | null;
  lastError: string | null;
  recentCues: CoachVoiceCue[];
}

/** AI 教练配置与实时运行态聚合快照 */
export interface AiCoachSnapshot {
  config: AiCoachPublicConfig;
  liveStatus: LiveCoachStatus;
}

/** 大模型连通性自检返回结果 */
export interface LlmTestResult {
  ok: boolean;
  model: string;
  latencyMs: number;
  replyPreview: string;
}

/** 单局复盘焦点玩家核心统计摘要 */
export interface FocusPlayerDigest {
  puuid: string;
  participantId: number;
  riotId: string;
  championId: number;
  championName: string;
  teamId: number;
  position: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  killParticipationPct: number;
  cs: number;
  csPerMin: number;
  goldEarned: number;
  goldPerMin: number;
  damageToChampions: number;
  damagePerMin: number;
  damageSharePct: number;
  damageTaken: number;
  damageTakenSharePct: number;
  visionScore: number;
  visionPerMin: number;
  wardsPlaced: number;
  wardsKilled: number;
  turretDamage: number;
  objectiveDamage: number;
}

/** 对线期关键时间节点经济与补刀差值检查点 */
export interface LaneCheckpoint {
  minute: number;
  cs: number;
  opponentCs: number | null;
  csDiff: number | null;
  gold: number;
  opponentGold: number | null;
  goldDiff: number | null;
  level: number;
  opponentLevel: number | null;
  opponentChampionId: number | null;
  opponentChampionName: string | null;
}

/** 焦点玩家阵亡复盘账本条目 */
export interface DeathEventDigest {
  timestampMs: number;
  timeLabel: string;
  zone: string;
  killerChampionId: number | null;
  killerChampionName: string;
  assistersCount: number;
  isolated: boolean;
  objectiveLostAfter: string | null;
}

/** 双方地图资源与镀层控图汇总 */
export interface ObjectiveSummary {
  allyDragons: number;
  enemyDragons: number;
  allyGrubs: number;
  enemyGrubs: number;
  allyHeralds: number;
  enemyHeralds: number;
  allyBarons: number;
  enemyBarons: number;
  allyPlates: number;
  enemyPlates: number;
}

/** 单条确定性复盘改进建议 */
export interface CoachPoint {
  severity: string;
  timeLabel: string | null;
  title: string;
  detail: string;
  actionItem: string;
}

/** 单局确定性战绩复盘摘要 */
export interface MatchReviewDigest {
  gameId: string;
  gameMode: string;
  queueId: number;
  durationSeconds: number;
  durationLabel: string;
  timelineAvailable: boolean;
  focusPlayer: FocusPlayerDigest;
  teamKills: number;
  enemyKills: number;
  laneCheckpoints: LaneCheckpoint[];
  deathLedger: DeathEventDigest[];
  objectives: ObjectiveSummary;
  summaryHeadline: string;
  highlights: string[];
  improvementPoints: CoachPoint[];
  nextGameChecklist: string[];
}

/** 大模型输出的单条关键失误复盘项 */
export interface AiReviewMistake {
  timeLabel: string;
  issue: string;
  fix: string;
}

/** 大模型生成的结构化单局复盘报告 */
export interface AiReviewReport {
  headline: string;
  strengths: string[];
  keyMistakes: AiReviewMistake[];
  nextGameChecklist: string[];
  rawMarkdown: string;
  model: string;
  providerPreset: string;
  generatedAt: number;
  latencyMs: number;
}

/** 发起单局复盘分析请求参数 */
export interface AnalyzeMatchRequest {
  gameId: string;
  game: Record<string, unknown>;
  timeline?: Record<string, unknown> | null;
  focusPuuid?: string;
  championNames?: Record<number, string>;
  useLlm?: boolean;
  forceRefresh?: boolean;
}

/** 单局复盘分析返回载荷 */
export interface AnalyzeMatchResponse {
  digest: MatchReviewDigest;
  llmReport: AiReviewReport | null;
  llmError: string | null;
  fromCache: boolean;
}

/** 内置主流 OpenAI 兼容模型服务预设 */
export const PROVIDER_PRESETS: Array<{
  id: CoachProviderPreset;
  label: string;
  baseUrl: string;
  defaultModel: string;
}> = [
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat" },
  { id: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini" },
  { id: "qwen", label: "通义千问 (DashScope)", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", defaultModel: "qwen-plus" },
  { id: "zhipu", label: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", defaultModel: "glm-4-flash" },
  { id: "ollama", label: "本地 Ollama（免 Key）", baseUrl: "http://127.0.0.1:11434/v1", defaultModel: "qwen2.5:7b" },
  { id: "custom", label: "自定义 OpenAI 兼容接口", baseUrl: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat" },
];

/** 内置 AI 教练人格选项列表 */
export const COACH_PERSONAS: Array<{ id: CoachPersona; label: string; desc: string }> = [
  { id: "analyst", label: "理性数据分析师", desc: "客观克制，聚焦数据差值与时间点" },
  { id: "strict", label: "严厉主教练", desc: "直击失误要害，给明确整改动作" },
  { id: "encouraging", label: "鼓励型陪练", desc: "先肯定亮点，再给最易上手的改进项" },
];
