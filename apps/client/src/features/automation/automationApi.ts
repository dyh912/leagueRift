import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface AutomationConfig {
  autoAcceptEnabled: boolean;
  autoAcceptDelaySeconds: number;
  autoPlayAgainEnabled: boolean;
  autoPickEnabled: boolean;
  autoPickChampions: number[];
  autoPickDelaySeconds: number;
  autoPickLockImmediately: boolean;
  autoBanEnabled: boolean;
  autoBanChampions: number[];
  autoBanDelaySeconds: number;
  autoBanLockImmediately: boolean;
  autoBanAvoidTeammateIntent: boolean;
  aramBenchSwapEnabled: boolean;
  aramBenchChampions: number[];
  aramBenchGrabDelaySeconds: number;
  skipCustomGames: boolean;
}

export interface PendingAutomationAction {
  kind: string;
  label: string;
  executeAt: number;
  championId: number | null;
}

export interface AutomationLogEntry {
  timestamp: number;
  level: string;
  message: string;
}

export interface AutomationStatus {
  temporarilyDisabled: boolean;
  currentPhase: string;
  isCustomGame: boolean;
  pendingAction: PendingAutomationAction | null;
  lastAction: string | null;
  lastError: string | null;
  recentLogs: AutomationLogEntry[];
}

export interface AutomationSnapshot {
  config: AutomationConfig;
  status: AutomationStatus;
}

export const defaultAutomationConfig: AutomationConfig = {
  autoAcceptEnabled: false,
  autoAcceptDelaySeconds: 1,
  autoPlayAgainEnabled: false,
  autoPickEnabled: false,
  autoPickChampions: [],
  autoPickDelaySeconds: 1,
  autoPickLockImmediately: false,
  autoBanEnabled: false,
  autoBanChampions: [],
  autoBanDelaySeconds: 1,
  autoBanLockImmediately: false,
  autoBanAvoidTeammateIntent: true,
  aramBenchSwapEnabled: false,
  aramBenchChampions: [],
  aramBenchGrabDelaySeconds: 1,
  skipCustomGames: true,
};

export const defaultAutomationStatus: AutomationStatus = {
  temporarilyDisabled: false,
  currentPhase: "",
  isCustomGame: false,
  pendingAction: null,
  lastAction: null,
  lastError: null,
  recentLogs: [],
};

const FALLBACK_STORAGE_KEY = "leaguerift.automation-config.v1";

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function clampDelay(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(10, Math.trunc(value)));
}

function normalizeChampionIds(ids: readonly number[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const id of ids) {
    if (Number.isSafeInteger(id) && id > 0 && id < 60_000 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= 20) break;
    }
  }
  return out;
}

export function normalizeAutomationConfig(input: Partial<AutomationConfig> | undefined): AutomationConfig {
  const raw = input ?? {};
  return {
    autoAcceptEnabled: Boolean(raw.autoAcceptEnabled),
    autoAcceptDelaySeconds: clampDelay(raw.autoAcceptDelaySeconds ?? 1),
    autoPlayAgainEnabled: Boolean(raw.autoPlayAgainEnabled),
    autoPickEnabled: Boolean(raw.autoPickEnabled),
    autoPickChampions: normalizeChampionIds(raw.autoPickChampions ?? []),
    autoPickDelaySeconds: clampDelay(raw.autoPickDelaySeconds ?? 1),
    autoPickLockImmediately: Boolean(raw.autoPickLockImmediately),
    autoBanEnabled: Boolean(raw.autoBanEnabled),
    autoBanChampions: normalizeChampionIds(raw.autoBanChampions ?? []),
    autoBanDelaySeconds: clampDelay(raw.autoBanDelaySeconds ?? 1),
    autoBanLockImmediately: Boolean(raw.autoBanLockImmediately),
    autoBanAvoidTeammateIntent: raw.autoBanAvoidTeammateIntent !== false,
    aramBenchSwapEnabled: Boolean(raw.aramBenchSwapEnabled),
    aramBenchChampions: normalizeChampionIds(raw.aramBenchChampions ?? []),
    aramBenchGrabDelaySeconds: clampDelay(raw.aramBenchGrabDelaySeconds ?? 1),
    skipCustomGames: raw.skipCustomGames !== false,
  };
}

let fallbackStatus: AutomationStatus = { ...defaultAutomationStatus };

function readFallbackConfig(): AutomationConfig {
  if (typeof window === "undefined") return { ...defaultAutomationConfig };
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return { ...defaultAutomationConfig };
    return normalizeAutomationConfig(JSON.parse(raw) as Partial<AutomationConfig>);
  } catch {
    return { ...defaultAutomationConfig };
  }
}

export async function getAutomationState(): Promise<AutomationSnapshot> {
  if (isTauriRuntime()) {
    return invoke<AutomationSnapshot>("automation_get_state");
  }
  return { config: readFallbackConfig(), status: { ...fallbackStatus } };
}

export async function updateAutomationConfig(config: AutomationConfig): Promise<AutomationSnapshot> {
  const normalized = normalizeAutomationConfig(config);
  if (isTauriRuntime()) {
    return invoke<AutomationSnapshot>("automation_update_config", { config: normalized });
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // 忽略 Web 预览环境下的存储配额错误。
    }
  }
  return { config: normalized, status: { ...fallbackStatus } };
}

export async function setAutomationPaused(paused: boolean): Promise<AutomationSnapshot> {
  if (isTauriRuntime()) {
    return invoke<AutomationSnapshot>("automation_set_paused", { paused });
  }
  fallbackStatus = { ...fallbackStatus, temporarilyDisabled: paused, pendingAction: paused ? null : fallbackStatus.pendingAction };
  return { config: readFallbackConfig(), status: { ...fallbackStatus } };
}

export async function cancelPendingAutomation(): Promise<AutomationSnapshot> {
  if (isTauriRuntime()) {
    return invoke<AutomationSnapshot>("automation_cancel_pending");
  }
  fallbackStatus = { ...fallbackStatus, pendingAction: null };
  return { config: readFallbackConfig(), status: { ...fallbackStatus } };
}

export function subscribeAutomationState(listener: (snapshot: AutomationSnapshot) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void listen<AutomationSnapshot>("automation://state", (event) => {
    if (!disposed) listener(event.payload);
  }).then((fn) => {
    if (disposed) fn();
    else unlisten = fn;
  }).catch(() => undefined);
  return () => {
    disposed = true;
    unlisten?.();
  };
}
