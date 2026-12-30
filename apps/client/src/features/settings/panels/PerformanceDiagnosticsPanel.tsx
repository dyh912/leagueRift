import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getWeGameSessionStatus } from "../../../bridge";
import { getBridgeRequestMetrics, type DiagnosticsRequestMetric } from "../../../diagnostics/DiagnosticsRequestMetrics";
import { getMatchCacheStats } from "../../../match-cache";
import { requestCoordinator } from "../../../request/RequestCoordinator";
import { getDesktopFrameStats, getDesktopPerformanceSnapshot, type FrameWindowStats } from "../../../performance/DesktopPerformanceMonitor";
import { SettingsRow, SettingsSection, SettingsStatus, SettingsSwitch } from "../SettingsControls";

const enabledKey = "leaguerift:advanced-diagnostics-enabled";

interface NativeDiagnostics {
  samples: DiagnosticsRequestMetric[];
  requestsLast60Seconds: number;
}

export function PerformanceDiagnosticsPanel({ lcuConnected }: { lcuConnected: boolean }) {
  const [enabled, setEnabled] = useState(() => import.meta.env.DEV || localStorage.getItem(enabledKey) === "true");
  const [snapshot, setSnapshot] = useState<NativeDiagnostics>();
  const [weGameAvailable, setWeGameAvailable] = useState<boolean>();
  const [runtime, setRuntime] = useState(() => getDesktopPerformanceSnapshot());
  const [frameStats, setFrameStats] = useState<Record<string, FrameWindowStats>>({});
  const [, refresh] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const poll = () => {
      refresh((value) => value + 1);
      setRuntime(getDesktopPerformanceSnapshot());
      setFrameStats(Object.fromEntries(getDesktopFrameStats()));
      if (!("__TAURI_INTERNALS__" in window)) return;
      void invoke<NativeDiagnostics>("get_request_diagnostics")
        .then((value) => { if (active) setSnapshot(value); })
        .catch(() => { if (active) setSnapshot(undefined); });
      void getWeGameSessionStatus()
        .then((value) => { if (active) setWeGameAvailable(value.available); })
        .catch(() => { if (active) setWeGameAvailable(undefined); });
    };
    poll();
    const timer = window.setInterval(poll, 5_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [enabled]);

  const bridge = getBridgeRequestMetrics();
  const recentBridge = bridge.filter((sample) => Date.now() - sample.at <= 60_000);
  const native = snapshot?.samples ?? [];
  const cache = getMatchCacheStats();
  const coordinator = requestCoordinator.stats();
  const hits = cache.summaryHit + cache.detailHit + cache.timelineHit;
  const misses = cache.summaryMiss + cache.detailMiss + cache.timelineMiss;
  const ratio = hits + misses ? `${Math.round(hits / (hits + misses) * 100)}%` : "待采样";
  const sgpAvailable = native.some((sample) => sample.source === "sgp" && sample.success);
  const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;

  function setDiagnosticsEnabled(value: boolean) {
    setEnabled(value);
    localStorage.setItem(enabledKey, String(value));
  }

  return <SettingsSection eyebrow="开发者" title="性能诊断" description="仅在开发模式或手动启用时采样。请求只记录分类，不记录 URL、账号和凭据。">
    {!import.meta.env.DEV && <SettingsRow title="高级诊断" description="仅在打开设置页期间每 5 秒刷新。"><SettingsSwitch checked={enabled} onChange={setDiagnosticsEnabled} label="启用高级诊断"/></SettingsRow>}
    {enabled && <>
      <SettingsRow title="客户端状态" description={`LCU ${lcuConnected ? "已连接" : "未连接"} · SGP ${sgpAvailable ? "可用" : native.some((sample) => sample.source === "sgp") ? "请求失败" : "待检测"} · WeGame ${weGameAvailable === undefined ? "待检测" : weGameAvailable ? "可用" : "不可用"}`}><SettingsStatus tone={lcuConnected ? "ok" : "warn"}>{lcuConnected ? "运行中" : "离线"}</SettingsStatus></SettingsRow>
      <SettingsRow title="请求" description={`当前 ${coordinator.activeRequests} · 过去 60 秒本机 ${(snapshot?.requestsLast60Seconds ?? 0)} / 桥接 ${recentBridge.length} · 去重 ${coordinator.dedupedRequests}`}><span>桥接总计 {coordinator.startedRequests}</span></SettingsRow>
      <SettingsRow title="平均响应" description={`Summary ${averageMs(native, bridge, ["sgp.summary", "lcu.matchHistory"], "bridge.summary")} · Details ${averageMs(native, bridge, ["sgp.details"], "bridge.details")} · Timeline ${averageMs(native, bridge, ["lcu.timeline"], "bridge.timeline")}`}><span>本机优先</span></SettingsRow>
      <SettingsRow title="Match Cache" description={`Summary ${cache.summaryHit}/${cache.summaryMiss} · Detail ${cache.detailHit}/${cache.detailMiss} · Timeline ${cache.timelineHit}/${cache.timelineMiss} · 淘汰 ${cache.evictionCount}`}><span>命中率 {ratio}</span></SettingsRow>
      <SettingsRow title="内存" description={`Timeline ${mb(cache.memoryBytes)} · JS Heap ${heap === undefined ? "不可用" : mb(heap)} · Rust 进程内存未接入`}><span>会话数据</span></SettingsRow>
      <SettingsRow title="WebView2 / 显示" description={`Runtime ${runtime.webView2Runtime} · CPU ${runtime.hardwareConcurrency} threads · screen ${runtime.screenResolution} · DPR ${runtime.devicePixelRatio}`}><span>{runtime.visibilityState}</span></SettingsRow>
      <SettingsRow title="WebGL / Gwen" description={`GPU ${runtime.webGlVendor ?? "不可用"} · ${runtime.webGlRenderer ?? "尚未创建"} · canvas ${runtime.canvasResolution ?? "尚未创建"} · contextLost ${runtime.contextLost}`}><span>{runtime.tier}</span></SettingsRow>
      <SettingsRow title="动画帧" description={`Gwen ${frameSummary(frameStats.gwen)} · Theme ${frameSummary(frameStats.theme)}`}><span>长任务 ${runtime.longTaskCount} · RAF ${runtime.activity.activeAnimationFrames}</span></SettingsRow>
      <SettingsRow title="活动资源" description={`intervals ${runtime.activity.activeIntervals} · timeouts ${runtime.activity.activeTimeouts} · subscriptions ${runtime.activity.activeSubscriptions} · Gwen renderer ${runtime.activity.activeGwenRenderers}`}><span>生命周期计数</span></SettingsRow>
    </>}
  </SettingsSection>;
}

function averageMs(native: DiagnosticsRequestMetric[], bridge: DiagnosticsRequestMetric[], nativeCategories: string[], bridgeCategory: string): string {
  const fromNative = native.filter((sample) => nativeCategories.includes(sample.category) && !sample.cacheHit);
  const values = fromNative.length ? fromNative : bridge.filter((sample) => sample.category === bridgeCategory && !sample.cacheHit);
  return values.length ? `${Math.round(values.reduce((sum, sample) => sum + sample.durationMs, 0) / values.length)} ms` : "待采样";
}

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function frameSummary(value: FrameWindowStats | undefined): string {
  if (!value?.sampleCount) return "待采样";
  return `${value.fps.toFixed(1)} FPS · avg ${value.averageFrameTimeMs.toFixed(1)}ms · p95 ${value.p95FrameTimeMs.toFixed(1)}ms · max ${value.maxFrameTimeMs.toFixed(1)}ms`;
}
