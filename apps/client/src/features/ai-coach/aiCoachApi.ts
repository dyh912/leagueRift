import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  buildFallbackAnalyzeResponse,
  buildFallbackDemoCue,
} from "./api/fallbackDigest";
import type {
  AiCoachConfigPatch,
  AiCoachPublicConfig,
  AiCoachSnapshot,
  AnalyzeMatchRequest,
  AnalyzeMatchResponse,
  CoachVoiceCue,
  LlmTestResult,
} from "./api/types";

export {
  COACH_PERSONAS,
  PROVIDER_PRESETS,
  type AiCoachConfigPatch,
  type AiCoachPublicConfig,
  type AiCoachSnapshot,
  type AiReviewMistake,
  type AiReviewReport,
  type AnalyzeMatchRequest,
  type AnalyzeMatchResponse,
  type CoachPersona,
  type CoachPoint,
  type CoachProviderPreset,
  type CoachVoiceCue,
  type DeathEventDigest,
  type FocusPlayerDigest,
  type LaneCheckpoint,
  type LiveCoachStatus,
  type LlmTestResult,
  type MatchReviewDigest,
  type ObjectiveSummary,
} from "./api/types";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createInitialSnapshot(): AiCoachSnapshot {
  return {
    config: {
      providerPreset: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      hasApiKey: false,
      apiKeyMasked: "",
      persona: "analyst",
      timeoutSeconds: 25,
      voiceCoachEnabled: false,
      voiceTtsEnabled: true,
      voiceRate: 1.05,
      voiceVolume: 0.85,
      livePollIntervalMs: 2000,
      cueObjectivesEnabled: true,
      cueCsPaceEnabled: true,
      cueDeathReviewEnabled: true,
      cueDeathUseLlm: false,
    },
    liveStatus: {
      polling: false,
      gameflowPhase: "",
      liveConnected: false,
      lastGameTimeLabel: null,
      lastError: null,
      recentCues: [],
    },
  };
}

let memorySnapshot: AiCoachSnapshot = createInitialSnapshot();

/** 重置单测使用的浏览器预览内存快照 */
export function resetAiCoachMemorySnapshotForTest(): void {
  memorySnapshot = createInitialSnapshot();
}

/** 获取 AI 教练配置与实时运行状态快照 */
export async function getAiCoachState(): Promise<AiCoachSnapshot> {
  if (!isTauriRuntime()) return memorySnapshot;
  return invoke<AiCoachSnapshot>("ai_coach_get_state");
}

/** 更新 AI 教练模型参数与语音开关配置 */
export async function updateAiCoachConfig(patch: AiCoachConfigPatch): Promise<AiCoachSnapshot> {
  if (!isTauriRuntime()) {
    const nextConfig: AiCoachPublicConfig = {
      ...memorySnapshot.config,
      providerPreset: patch.providerPreset ?? memorySnapshot.config.providerPreset,
      baseUrl: patch.baseUrl ?? memorySnapshot.config.baseUrl,
      model: patch.model ?? memorySnapshot.config.model,
      persona: patch.persona ?? memorySnapshot.config.persona,
      timeoutSeconds: patch.timeoutSeconds ?? memorySnapshot.config.timeoutSeconds,
      voiceCoachEnabled: patch.voiceCoachEnabled ?? memorySnapshot.config.voiceCoachEnabled,
      voiceTtsEnabled: patch.voiceTtsEnabled ?? memorySnapshot.config.voiceTtsEnabled,
      voiceRate: patch.voiceRate ?? memorySnapshot.config.voiceRate,
      voiceVolume: patch.voiceVolume ?? memorySnapshot.config.voiceVolume,
      livePollIntervalMs: patch.livePollIntervalMs ?? memorySnapshot.config.livePollIntervalMs,
      cueObjectivesEnabled: patch.cueObjectivesEnabled ?? memorySnapshot.config.cueObjectivesEnabled,
      cueCsPaceEnabled: patch.cueCsPaceEnabled ?? memorySnapshot.config.cueCsPaceEnabled,
      cueDeathReviewEnabled: patch.cueDeathReviewEnabled ?? memorySnapshot.config.cueDeathReviewEnabled,
      cueDeathUseLlm: patch.cueDeathUseLlm ?? memorySnapshot.config.cueDeathUseLlm,
    };
    if (patch.clearApiKey) {
      nextConfig.hasApiKey = false;
      nextConfig.apiKeyMasked = "";
    } else if (patch.apiKey && patch.apiKey.trim()) {
      const trimmed = patch.apiKey.trim();
      nextConfig.hasApiKey = true;
      nextConfig.apiKeyMasked = trimmed.length > 8 ? `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}` : "••••••••";
    }
    memorySnapshot = { ...memorySnapshot, config: nextConfig };
    return memorySnapshot;
  }
  return invoke<AiCoachSnapshot>("ai_coach_update_config", { patch });
}

/** 测试当前配置的大模型连通性 */
export async function testAiCoachLlm(): Promise<LlmTestResult> {
  if (!isTauriRuntime()) {
    if (!memorySnapshot.config.hasApiKey && memorySnapshot.config.providerPreset !== "ollama") {
      throw new Error("请先配置模型 API Key");
    }
    return {
      ok: true,
      model: memorySnapshot.config.model,
      latencyMs: 120,
      replyPreview: "连接正常（预览模式）",
    };
  }
  return invoke<LlmTestResult>("ai_coach_test_llm");
}

/** 触发一条演示语音提示以验证播报链路 */
export async function emitDemoCoachCue(scenario: "objective" | "cs" | "death" = "objective"): Promise<CoachVoiceCue> {
  if (!isTauriRuntime()) {
    const cue = buildFallbackDemoCue(scenario);
    memorySnapshot = {
      ...memorySnapshot,
      liveStatus: {
        ...memorySnapshot.liveStatus,
        recentCues: [cue, ...memorySnapshot.liveStatus.recentCues].slice(0, 30),
      },
    };
    return cue;
  }
  return invoke<CoachVoiceCue>("ai_coach_emit_demo_cue", { scenario });
}

/** 清空近期语音教练提示记录 */
export async function clearCoachCues(): Promise<AiCoachSnapshot> {
  if (!isTauriRuntime()) {
    memorySnapshot = {
      ...memorySnapshot,
      liveStatus: { ...memorySnapshot.liveStatus, recentCues: [] },
    };
    return memorySnapshot;
  }
  return invoke<AiCoachSnapshot>("ai_coach_clear_cues");
}

/** 订阅本机 AI 教练状态推送事件 */
export function subscribeAiCoachState(onChange: (snapshot: AiCoachSnapshot) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let active = true;
  let unlisten: (() => void) | null = null;
  void listen<AiCoachSnapshot>("ai-coach://state", (event) => {
    if (active) onChange(event.payload);
  }).then((dispose) => {
    if (!active) dispose();
    else unlisten = dispose;
  });
  return () => {
    active = false;
    unlisten?.();
  };
}

/** 订阅本机 AI 教练实时语音提示事件 */
export function subscribeAiCoachCue(onCue: (cue: CoachVoiceCue) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let active = true;
  let unlisten: (() => void) | null = null;
  void listen<CoachVoiceCue>("ai-coach://cue", (event) => {
    if (active) onCue(event.payload);
  }).then((dispose) => {
    if (!active) dispose();
    else unlisten = dispose;
  });
  return () => {
    active = false;
    unlisten?.();
  };
}

/** 对指定单局战绩执行确定性复盘摘要与可选大模型诊断 */
export async function analyzeMatchWithCoach(request: AnalyzeMatchRequest): Promise<AnalyzeMatchResponse> {
  if (!isTauriRuntime()) {
    return buildFallbackAnalyzeResponse(request, memorySnapshot.config);
  }
  return invoke<AnalyzeMatchResponse>("ai_coach_analyze_match", { request });
}
