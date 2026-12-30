import { useEffect, useRef, useState } from "react";
import {
  COACH_PERSONAS,
  PROVIDER_PRESETS,
  clearCoachCues,
  emitDemoCoachCue,
  getAiCoachState,
  subscribeAiCoachCue,
  subscribeAiCoachState,
  testAiCoachLlm,
  updateAiCoachConfig,
  type AiCoachSnapshot,
  type CoachPersona,
  type CoachProviderPreset,
} from "./aiCoachApi";
import { isSpeechSynthesisAvailable, speakCoachText, stopCoachSpeech } from "./aiCoachVoice";
import "./AiCoachToolPanel.css";

export function AiCoachToolPanel({ onNotice }: { onNotice?: (message: string) => void }) {
  const [snapshot, setSnapshot] = useState<AiCoachSnapshot | null>(null);
  const [providerPreset, setProviderPreset] = useState<CoachProviderPreset>("deepseek");
  const [baseUrl, setBaseUrl] = useState("https://api.deepseek.com/v1");
  const [model, setModel] = useState("deepseek-chat");
  const [persona, setPersona] = useState<CoachPersona>("analyst");
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const voiceOptsRef = useRef({ enabled: true, rate: 1.05, volume: 0.85 });

  useEffect(() => {
    let active = true;
    const syncForm = (data: AiCoachSnapshot) => {
      setSnapshot(data);
      setProviderPreset(data.config.providerPreset);
      setBaseUrl(data.config.baseUrl);
      setModel(data.config.model);
      setPersona(data.config.persona);
      voiceOptsRef.current = {
        enabled: data.config.voiceTtsEnabled,
        rate: data.config.voiceRate,
        volume: data.config.voiceVolume,
      };
    };

    void getAiCoachState().then((data) => {
      if (active) syncForm(data);
    });
    const unlistenState = subscribeAiCoachState((next) => {
      if (active) syncForm(next);
    });
    const unlistenCue = subscribeAiCoachCue((cue) => {
      if (!active) return;
      speakCoachText(cue.text, voiceOptsRef.current);
    });
    return () => {
      active = false;
      unlistenState();
      unlistenCue();
    };
  }, []);

  const handlePresetChange = (nextPreset: CoachProviderPreset) => {
    setProviderPreset(nextPreset);
    const preset = PROVIDER_PRESETS.find((item) => item.id === nextPreset);
    if (preset && nextPreset !== "custom") {
      setBaseUrl(preset.baseUrl);
      setModel(preset.defaultModel);
    }
  };

  const handleSaveLlm = async () => {
    setSaving(true);
    try {
      const next = await updateAiCoachConfig({
        providerPreset,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        persona,
        apiKey: apiKeyDraft.trim() || undefined,
      });
      setSnapshot(next);
      setApiKeyDraft("");
      onNotice?.("已保存 AI 教练模型配置（密钥仅保存在本机桌面目录）");
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "保存模型配置失败");
    } finally {
      setSaving(false);
    }
  };

  const handleClearApiKey = async () => {
    setSaving(true);
    try {
      const next = await updateAiCoachConfig({ clearApiKey: true });
      setSnapshot(next);
      setApiKeyDraft("");
      onNotice?.("已清除本地 API Key");
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "清除失败");
    } finally {
      setSaving(false);
    }
  };

  const handleTestLlm = async () => {
    setTestingLlm(true);
    try {
      const result = await testAiCoachLlm();
      onNotice?.(`模型连通正常：${result.model}（${result.latencyMs}ms）`);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "模型连通性测试失败");
    } finally {
      setTestingLlm(false);
    }
  };

  const handlePatchVoice = async (patch: Parameters<typeof updateAiCoachConfig>[0], notice?: string) => {
    setSaving(true);
    try {
      const next = await updateAiCoachConfig(patch);
      setSnapshot(next);
      voiceOptsRef.current = {
        enabled: next.config.voiceTtsEnabled,
        rate: next.config.voiceRate,
        volume: next.config.voiceVolume,
      };
      if (notice) onNotice?.(notice);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "更新语音教练设置失败");
    } finally {
      setSaving(false);
    }
  };

  const handleDemoCue = async (scenario: "objective" | "cs" | "death") => {
    const cue = await emitDemoCoachCue(scenario);
    setSnapshot((prev) =>
      prev
        ? {
            ...prev,
            liveStatus: {
              ...prev.liveStatus,
              recentCues: [cue, ...prev.liveStatus.recentCues.filter((c) => c.id !== cue.id)].slice(0, 30),
            },
          }
        : prev,
    );
    const spoken = speakCoachText(cue.text, voiceOptsRef.current);
    onNotice?.(spoken ? "已触发模拟战术语音播报" : "已生成模拟战术提醒（当前环境未启用浏览器朗读）");
  };

  const config = snapshot?.config;
  const live = snapshot?.liveStatus;

  return (
    <div className="ai-coach-panel">
      <div className="tools-page-card-heading">
        <div>
          <span className="tools-page-card-index">TOOL 06 · AI COACH</span>
          <h2>AI 赛后复盘与实时语音教练</h2>
        </div>
        <span className="tools-page-card-status">
          {live?.polling ? (live.liveConnected ? `局内监听中 ${live.lastGameTimeLabel ?? ""}` : "等待对局载入") : config?.voiceCoachEnabled ? "待机（仅对局中轮询）" : "语音教练关闭"}
        </span>
      </div>

      <p>
        单局战绩详情已内置「AI 复盘」页签（无需 Key 即可做确定性对位/死亡账本诊断）；配置任意 OpenAI 兼容模型（BYOK）后可开启深度 AI 教练点评，并可在局内按小龙/巢虫/补刀/阵亡节点触发语音提醒。
      </p>

      <div className="ai-coach-group">
        <h3 className="ai-coach-group-title">1. BYOK 大模型配置（用于战绩深度复盘与阵亡点评）</h3>
        <div className="ai-coach-grid-2">
          <label className="ai-coach-field">
            模型服务预设
            <select
              aria-label="模型服务预设"
              className="ai-coach-select"
              value={providerPreset}
              onChange={(event) => handlePresetChange(event.target.value as CoachProviderPreset)}
            >
              {PROVIDER_PRESETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="ai-coach-field">
            教练风格
            <select
              aria-label="教练风格"
              className="ai-coach-select"
              value={persona}
              onChange={(event) => setPersona(event.target.value as CoachPersona)}
            >
              {COACH_PERSONAS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}（{item.desc}）
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="ai-coach-grid-2">
          <label className="ai-coach-field">
            Base URL（OpenAI 兼容）
            <input
              aria-label="模型 Base URL"
              className="ai-coach-input"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.deepseek.com/v1"
            />
          </label>
          <label className="ai-coach-field">
            模型名称
            <input
              aria-label="模型名称"
              className="ai-coach-input"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="deepseek-chat"
            />
          </label>
        </div>

        <label className="ai-coach-field">
          API Key（{config?.hasApiKey ? `已保存：${config.apiKeyMasked}，留空保持不变` : "未配置；本地 Ollama 可留空"}）
          <input
            aria-label="模型 API Key"
            type="password"
            className="ai-coach-input"
            value={apiKeyDraft}
            onChange={(event) => setApiKeyDraft(event.target.value)}
            placeholder={config?.hasApiKey ? "留空保留现有密钥，或输入新密钥覆盖" : "sk-..."}
          />
        </label>

        <div className="ai-coach-actions">
          <button type="button" className="ai-coach-btn ai-coach-btn-primary" disabled={saving} onClick={() => void handleSaveLlm()}>
            保存模型配置
          </button>
          <button type="button" className="ai-coach-btn" disabled={testingLlm || !config} onClick={() => void handleTestLlm()}>
            {testingLlm ? "测试中..." : "测试模型连通"}
          </button>
          {config?.hasApiKey && (
            <button type="button" className="ai-coach-btn" disabled={saving} onClick={() => void handleClearApiKey()}>
              清除密钥
            </button>
          )}
        </div>
        <span className="ai-coach-hint">
          安全说明：模型请求由桌面端 Rust 直接发出，API Key 仅保存在本机配置目录，不会上传至平台云端或写入浏览器 localStorage。
        </span>
      </div>

      <div className="ai-coach-group">
        <h3 className="ai-coach-group-title">2. 局内实时语音教练（基于本机 2999 Live Client）</h3>
        <div className="ai-coach-row">
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.voiceCoachEnabled)}
              disabled={saving || !config}
              onChange={(event) =>
                void handlePatchVoice(
                  { voiceCoachEnabled: event.target.checked },
                  event.target.checked ? "已开启局内实时语音教练（仅进入对局时监听）" : "已关闭实时语音教练",
                )
              }
            />
            启用局内实时语音教练（非对局零轮询）
          </label>
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.voiceTtsEnabled)}
              disabled={saving || !config}
              onChange={(event) => void handlePatchVoice({ voiceTtsEnabled: event.target.checked })}
            />
            开启中文语音朗读（{isSpeechSynthesisAvailable() ? "可用" : "当前环境不支持"}）
          </label>
        </div>

        <div className="ai-coach-row">
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.cueObjectivesEnabled)}
              disabled={saving || !config}
              onChange={(event) => void handlePatchVoice({ cueObjectivesEnabled: event.target.checked })}
            />
            小龙/巢虫/先锋/大龙前 45 秒提醒
          </label>
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.cueCsPaceEnabled)}
              disabled={saving || !config}
              onChange={(event) => void handlePatchVoice({ cueCsPaceEnabled: event.target.checked })}
            />
            10/15 分钟补刀节拍播报
          </label>
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.cueDeathReviewEnabled)}
              disabled={saving || !config}
              onChange={(event) => void handlePatchVoice({ cueDeathReviewEnabled: event.target.checked })}
            />
            阵亡黑屏冷静提醒
          </label>
          <label className="ai-coach-check">
            <input
              type="checkbox"
              checked={Boolean(config?.cueDeathUseLlm)}
              disabled={saving || !config || !config.cueDeathReviewEnabled}
              onChange={(event) => void handlePatchVoice({ cueDeathUseLlm: event.target.checked })}
            />
            阵亡时调用 LLM 一句话点评
          </label>
        </div>

        {config && (
          <div className="ai-coach-slider-row">
            <label>
              语速 {config.voiceRate.toFixed(2)}x
              <input
                type="range"
                min={0.75}
                max={1.45}
                step={0.05}
                value={config.voiceRate}
                onChange={(event) => void handlePatchVoice({ voiceRate: Number(event.target.value) })}
              />
            </label>
            <label>
              音量 {Math.round(config.voiceVolume * 100)}%
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={config.voiceVolume}
                onChange={(event) => void handlePatchVoice({ voiceVolume: Number(event.target.value) })}
              />
            </label>
          </div>
        )}

        <div className="ai-coach-status-strip">
          <span>客户端阶段：{live?.gameflowPhase || "未连接 / 大厅"}</span>
          <span>Live Client：{live?.liveConnected ? `已连接 (${live.lastGameTimeLabel ?? "--:--"})` : "未在对局中"}</span>
        </div>

        <div className="ai-coach-actions">
          <button type="button" className="ai-coach-btn" onClick={() => void handleDemoCue("objective")}>
            模拟演练：小龙预警
          </button>
          <button type="button" className="ai-coach-btn" onClick={() => void handleDemoCue("cs")}>
            模拟演练：10分钟补刀
          </button>
          <button type="button" className="ai-coach-btn" onClick={() => void handleDemoCue("death")}>
            模拟演练：阵亡提醒
          </button>
          <button type="button" className="ai-coach-btn" onClick={() => stopCoachSpeech()}>
            停止当前朗读
          </button>
          {(live?.recentCues.length ?? 0) > 0 && (
            <button
              type="button"
              className="ai-coach-btn"
              onClick={() => void clearCoachCues().then((next) => setSnapshot(next))}
            >
              清空记录
            </button>
          )}
        </div>

        {(live?.recentCues.length ?? 0) > 0 && (
          <div className="ai-coach-cues" aria-label="实时语音教练播报记录">
            {live!.recentCues.map((cue) => (
              <div className="ai-coach-cue-item" key={cue.id}>
                <div className="ai-coach-cue-head">
                  <span className="ai-coach-cue-badge">
                    [{cue.timeLabel}] {cue.category}
                  </span>
                  <span>{cue.source === "llm" ? "LLM 点评" : "规则引擎"}</span>
                </div>
                <div className="ai-coach-cue-text">{cue.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
