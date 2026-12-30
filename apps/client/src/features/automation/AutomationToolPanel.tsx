import { useEffect, useState } from "react";
import {
  cancelPendingAutomation,
  defaultAutomationConfig,
  defaultAutomationStatus,
  getAutomationState,
  setAutomationPaused,
  subscribeAutomationState,
  updateAutomationConfig,
  type AutomationConfig,
  type AutomationStatus,
} from "./automationApi";
import { ChampionPriorityPicker } from "./ChampionPriorityPicker";
import "./AutomationToolPanel.css";

export function AutomationToolPanel({ onNotice }: { onNotice?: (message: string) => void }) {
  const [config, setConfig] = useState<AutomationConfig>(defaultAutomationConfig);
  const [status, setStatus] = useState<AutomationStatus>(defaultAutomationStatus);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    void getAutomationState()
      .then((snapshot) => {
        if (disposed) return;
        setConfig(snapshot.config);
        setStatus(snapshot.status);
      })
      .catch((err: unknown) => {
        if (!disposed) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    const unsubscribe = subscribeAutomationState((snapshot) => {
      if (disposed) return;
      setConfig(snapshot.config);
      setStatus(snapshot.status);
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  async function patchConfig(patch: Partial<AutomationConfig>, notice?: string) {
    const next = { ...config, ...patch };
    setConfig(next);
    setSaving(true);
    setError("");
    try {
      const snapshot = await updateAutomationConfig(next);
      setConfig(snapshot.config);
      setStatus(snapshot.status);
      if (notice) onNotice?.(notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function togglePaused() {
    setSaving(true);
    setError("");
    try {
      const snapshot = await setAutomationPaused(!status.temporarilyDisabled);
      setConfig(snapshot.config);
      setStatus(snapshot.status);
      onNotice?.(snapshot.status.temporarilyDisabled ? "已暂停所有自动化" : "已恢复自动化监听");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancelPending() {
    setSaving(true);
    setError("");
    try {
      const snapshot = await cancelPendingAutomation();
      setStatus(snapshot.status);
      onNotice?.("已取消待执行的自动化操作");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const enabledCount = [
    config.autoAcceptEnabled,
    config.autoPlayAgainEnabled,
    config.autoPickEnabled,
    config.autoBanEnabled,
    config.aramBenchSwapEnabled,
  ].filter(Boolean).length;

  return (
    <div className="automation-panel">
      <div className="tools-page-card-heading">
        <div>
          <span className="tools-page-card-index">RUST LCU AUTOMATION</span>
          <h2>对局自动化</h2>
        </div>
        <span className="tools-page-card-status">
          {status.temporarilyDisabled ? "已暂停" : enabledCount > 0 ? `已开启 ${enabledCount} 项` : "全部关闭"}
        </span>
      </div>

      <p>
        由 Rust 原生监听 LCU 事件在后台执行（最小化到托盘仍可用），默认全部关闭；手动操作选人时会自动让出控制权，并默认跳过自定义比赛房间。
      </p>

      <div className="automation-toolbar">
        <span className="automation-meta">
          当前阶段：{status.currentPhase || "等待客户端"}
          {status.lastAction ? ` · 最近：${status.lastAction}` : ""}
        </span>
        <button
          type="button"
          className={`automation-btn ${status.temporarilyDisabled ? "automation-btn-warn" : ""}`}
          disabled={loading || saving}
          onClick={() => void togglePaused()}
        >
          {status.temporarilyDisabled ? "恢复自动化" : "临时暂停全部"}
        </button>
      </div>

      {status.temporarilyDisabled && (
        <div className="automation-banner" role="status">
          <span>自动化当前已临时暂停，不会自动接受、选禁或抢英雄。</span>
          <button type="button" className="automation-btn" disabled={saving} onClick={() => void togglePaused()}>
            恢复
          </button>
        </div>
      )}

      {status.pendingAction && (
        <div className="automation-banner automation-banner-pending" role="status">
          <span>{status.pendingAction.label}</span>
          <button type="button" className="automation-btn" disabled={saving} onClick={() => void handleCancelPending()}>
            立即取消
          </button>
        </div>
      )}

      {error && <p className="automation-error" role="alert">{error}</p>}

      <section className="automation-group">
        <h3 className="automation-group-title">游戏流（Gameflow）</h3>
        <div className="automation-row">
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoAcceptEnabled}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoAcceptEnabled: event.target.checked })}
            />
            <span>自动接受对局</span>
          </label>
          <label className="automation-delay">
            <span>延迟（秒）</span>
            <input
              type="number"
              className="automation-number"
              min={0}
              max={10}
              value={config.autoAcceptDelaySeconds}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoAcceptDelaySeconds: Number(event.target.value) })}
            />
          </label>
        </div>

        <div className="automation-row">
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoPlayAgainEnabled}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoPlayAgainEnabled: event.target.checked })}
            />
            <span>结算后自动回到房间（再来一局）</span>
          </label>
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.skipCustomGames}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ skipCustomGames: event.target.checked })}
            />
            <span>跳过自定义/赛事房间（推荐）</span>
          </label>
        </div>
      </section>

      <section className="automation-group">
        <h3 className="automation-group-title">自动选人（Auto Pick）</h3>
        <div className="automation-row">
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoPickEnabled}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoPickEnabled: event.target.checked })}
            />
            <span>启用自动预选 / 锁定英雄</span>
          </label>
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoPickLockImmediately}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoPickLockImmediately: event.target.checked })}
            />
            <span>立即锁定（不勾则仅预选）</span>
          </label>
          <label className="automation-delay">
            <span>延迟（秒）</span>
            <input
              type="number"
              className="automation-number"
              min={0}
              max={10}
              value={config.autoPickDelaySeconds}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoPickDelaySeconds: Number(event.target.value) })}
            />
          </label>
        </div>
        <ChampionPriorityPicker
          label="自动选人优先英雄"
          championIds={config.autoPickChampions}
          disabled={loading || saving}
          onChange={(ids) => void patchConfig({ autoPickChampions: ids })}
        />
      </section>

      <section className="automation-group">
        <h3 className="automation-group-title">自动禁用（Auto Ban）</h3>
        <div className="automation-row">
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoBanEnabled}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoBanEnabled: event.target.checked })}
            />
            <span>启用自动禁用英雄</span>
          </label>
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoBanAvoidTeammateIntent}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoBanAvoidTeammateIntent: event.target.checked })}
            />
            <span>避开队友预选英雄</span>
          </label>
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.autoBanLockImmediately}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoBanLockImmediately: event.target.checked })}
            />
            <span>立即锁定禁用</span>
          </label>
          <label className="automation-delay">
            <span>延迟（秒）</span>
            <input
              type="number"
              className="automation-number"
              min={0}
              max={10}
              value={config.autoBanDelaySeconds}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ autoBanDelaySeconds: Number(event.target.value) })}
            />
          </label>
        </div>
        <ChampionPriorityPicker
          label="自动禁用优先英雄"
          championIds={config.autoBanChampions}
          disabled={loading || saving}
          onChange={(ids) => void patchConfig({ autoBanChampions: ids })}
        />
      </section>

      <section className="automation-group">
        <h3 className="automation-group-title">大乱斗备战席自动抢换（ARAM Bench）</h3>
        <div className="automation-row">
          <label className="automation-check">
            <input
              type="checkbox"
              checked={config.aramBenchSwapEnabled}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ aramBenchSwapEnabled: event.target.checked })}
            />
            <span>启用备战席优先抢换</span>
          </label>
          <label className="automation-delay">
            <span>防锁冷却延迟（秒）</span>
            <input
              type="number"
              className="automation-number"
              min={0}
              max={10}
              value={config.aramBenchGrabDelaySeconds}
              disabled={loading || saving}
              onChange={(event) => void patchConfig({ aramBenchGrabDelaySeconds: Number(event.target.value) })}
            />
          </label>
        </div>
        <ChampionPriorityPicker
          label="大乱斗心仪英雄"
          championIds={config.aramBenchChampions}
          disabled={loading || saving}
          onChange={(ids) => void patchConfig({ aramBenchChampions: ids })}
        />
      </section>

      {status.recentLogs.length > 0 && (
        <ul className="automation-logs" aria-label="自动化最近记录">
          {status.recentLogs.slice(0, 5).map((entry) => (
            <li
              key={`${entry.timestamp}-${entry.message}`}
              className={entry.level === "error" ? "automation-log-error" : undefined}
            >
              {entry.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
