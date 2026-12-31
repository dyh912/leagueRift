import { getVersion } from "@tauri-apps/api/app";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { AUTO_CHECK_DELAY_MS as autoCheckDelayMs, AUTO_CHECK_INTERVAL_MS as autoCheckIntervalMs,
  UPDATE_REQUEST_TIMEOUT_MS as requestTimeoutMs, LEAGUERIFT_UPDATE_TARGET, isSupportedWindowsUpdateArtifact } from "./update.constants";
import { getAppSettings, updateAppSettingsSection } from "../settings/settings.store";
import { compareUpdateVersions as compareSemver, parseUpdateVersion as semverParts } from "./updateVersion";
import {
  activeUpdateActivity,
  prepareUpdateInstall,
} from "./updateActivity";
import { nativeUpdateActivity } from "./updateNativeActivity";
import { canStartBackgroundUpdateDownload } from "./updateDownloadGuard";
import { getUpdateState, setUpdateState } from "./update.store";
import type {
  UpdateError,
  UpdateErrorCode,
  UpdateState,
} from "./update.types";


type UpdateServiceConfig = {
  autoCheck: boolean;
  autoDownload: boolean;
};

let activeUpdate: Update | null = null;
let busy = false;
let initialized = false;
let lastCheckMs = 0;
let config: UpdateServiceConfig = { autoCheck: true, autoDownload: false };
let autoCheckTimer: number | undefined;
let backgroundDownloadTimer: number | undefined;
let backgroundDownloadGeneration = 0;

function updaterIsOffline(): boolean { return navigator.onLine === false; }

function clearBackgroundDownloadTimer() {
  if (backgroundDownloadTimer !== undefined) window.clearTimeout(backgroundDownloadTimer);
  backgroundDownloadTimer = undefined;
}

function deferBackgroundDownload() {
  clearBackgroundDownloadTimer();
  if (!config.autoDownload || !activeUpdate || !getUpdateState().updaterAvailable) return;
  backgroundDownloadTimer = window.setTimeout(() => {
    backgroundDownloadTimer = undefined;
    if (config.autoDownload && getUpdateState().status === "available") void downloadUpdate({ background: true });
  }, 60_000);
}

function friendlyError(code: UpdateErrorCode, _detail: unknown): UpdateError {
  void _detail;
  const messages: Record<UpdateErrorCode, string> = {
    CHECK_FAILED: "无法连接更新服务器，请稍后重试。",
    NETWORK_ERROR: "网络连接失败，请检查网络后重试。",
    INVALID_RESPONSE: "更新服务器返回的数据无效，本次检查已停止。",
    NO_UPDATE: "当前已是最新版本。",
    DOWNLOAD_FAILED: "更新包下载失败，可重新下载。",
    SIGNATURE_INVALID: "更新包安全验证失败，本次更新已停止。",
    INSTALL_FAILED: "启动更新安装失败，可稍后重试。",
    OFFLINE: "当前处于离线状态，暂时无法更新。",
    UPDATE_IN_PROGRESS: "已有一个更新任务正在进行中。",
  };
  return { code, message: messages[code] };
}

function errorFromException(exception: unknown, fallback: UpdateErrorCode): UpdateError {
  const raw = exception instanceof Error ? exception.message : String(exception);
  const normalized = raw.toLowerCase();
  if (normalized.includes("invalid_response")) return friendlyError("INVALID_RESPONSE", raw);
  if (normalized.includes("signature") || normalized.includes("minisign")) return friendlyError("SIGNATURE_INVALID", raw);
  if (["network", "fetch", "dns", "resolve", "error sending request"].some((hint) => normalized.includes(hint))) {
    return friendlyError(fallback === "DOWNLOAD_FAILED" ? fallback : "NETWORK_ERROR", raw);
  }
  return friendlyError(fallback, raw);
}

function validateUpdateResponse(update: Update): void {
  const raw = (update.rawJson ?? {}) as Record<string, unknown>;
  const version = typeof raw.version === "string" && raw.version ? raw.version : update.version;
  const platforms = raw.platforms && typeof raw.platforms === "object"
    ? (raw.platforms as Record<string, { url?: unknown; signature?: unknown } | undefined>)
    : undefined;
  const platformEntry = platforms?.[LEAGUERIFT_UPDATE_TARGET] ?? platforms?.["windows-x86_64-nsis"];
  const url = raw.url ?? platformEntry?.url;
  const signature = raw.signature ?? platformEntry?.signature;
  const publishedAt = raw.pub_date;
  if (!semverParts(version)) throw new Error(`INVALID_RESPONSE:${version}`);
  if (!isSupportedWindowsUpdateArtifact(url)) throw new Error("INVALID_RESPONSE:url");
  if (typeof signature !== "string" || !signature.trim()) throw new Error("INVALID_RESPONSE:signature");
  if (publishedAt !== undefined && typeof publishedAt !== "string") {
    throw new Error("INVALID_RESPONSE:pub_date");
  }
  if (typeof publishedAt === "string" && !Number.isFinite(Date.parse(publishedAt))) throw new Error("INVALID_RESPONSE:pub_date");
  const current = update.currentVersion || "0.0.0";
  if (compareSemver(version, current) <= 0) throw new Error(`NO_UPDATE:${version}`);
}

function updateMetadata(update: Update) {
  return {
    version: update.version,
    currentVersion: update.currentVersion,
    notes: update.body ?? "",
    publishedAt: update.date,
  };
}

function clearAutoCheckTimer() {
  if (autoCheckTimer !== undefined) {
    window.clearTimeout(autoCheckTimer);
    autoCheckTimer = undefined;
  }
}

export function stopUpdateTimers(): void {
  backgroundDownloadGeneration += 1;
  clearAutoCheckTimer();
  clearBackgroundDownloadTimer();
  initialized = false;
}

function scheduleAutoCheck(delayMs = autoCheckIntervalMs) {
  clearAutoCheckTimer();
  if (!config.autoCheck || !getUpdateState().updaterAvailable || import.meta.env.DEV) return;
  autoCheckTimer = window.setTimeout(() => {
    autoCheckTimer = undefined;
    void checkUpdate({ manual: false });
  }, delayMs);
}

export function syncUpdateSettings(next: Pick<UpdateState, "updaterAvailable"> & UpdateServiceConfig): void {
  const updaterAvailable = next.updaterAvailable;
  config = { autoCheck: next.autoCheck, autoDownload: next.autoDownload };
  if (!updaterAvailable || !config.autoDownload) {
    backgroundDownloadGeneration += 1;
    clearBackgroundDownloadTimer();
  }
  setUpdateState({ updaterAvailable });
  if (!updaterAvailable || !config.autoCheck || import.meta.env.DEV) {
    clearAutoCheckTimer();
    initialized = false;
    return;
  }
  if (initialized) return;
  initialized = true;
  scheduleAutoCheck(autoCheckDelayMs);
}

export async function initializeUpdateService(
  settings: Pick<UpdateState, "updaterAvailable"> & UpdateServiceConfig,
): Promise<void> {
  syncUpdateSettings(settings);
  if (!settings.updaterAvailable) return;
  try {
    const currentVersion = await getVersion();
    setUpdateState({ currentVersion });
    const previous = getAppSettings().updates.lastKnownVersion;
    if (previous && semverParts(previous) && compareSemver(currentVersion, previous) > 0) {
      setUpdateState({ updatedVersion: currentVersion });
    }
    if (previous !== currentVersion) updateAppSettingsSection("updates", { lastKnownVersion: currentVersion });
  } catch (error) {
    setUpdateState({ error: errorFromException(error, "CHECK_FAILED") });
  }
}

export async function checkUpdate({ manual = true }: { manual?: boolean } = {}): Promise<void> {
  const state = getUpdateState();
  if (!state.updaterAvailable) {
    setUpdateState({ status: "error", error: friendlyError("CHECK_FAILED", "web") });
    return;
  }
  if (import.meta.env.DEV && !manual) return;
  if (busy) {
    if (manual) setUpdateState({ error: friendlyError("UPDATE_IN_PROGRESS", "busy") });
    else scheduleAutoCheck();
    return;
  }
  if (state.status === "downloaded") {
    if (manual) setUpdateState({ error: friendlyError("UPDATE_IN_PROGRESS", "downloaded update ready") });
    else scheduleAutoCheck();
    return;
  }
  if (updaterIsOffline()) {
    await releaseActiveUpdate();
    setUpdateState({ status: "error", update: undefined, download: undefined, error: friendlyError("OFFLINE", "offline"), dialogDismissed: !manual });
    lastCheckMs = Date.now();
    scheduleAutoCheck();
    return;
  }
  const elapsedMs = Date.now() - lastCheckMs;
  if (!manual && elapsedMs < autoCheckIntervalMs) {
    scheduleAutoCheck(autoCheckIntervalMs - elapsedMs);
    return;
  }

  busy = true;
  let autoDownload = false;
  setUpdateState({ status: "checking", error: undefined });
  try {
    lastCheckMs = Date.now();
    await releaseActiveUpdate();
    activeUpdate = await check({ target: LEAGUERIFT_UPDATE_TARGET, timeout: requestTimeoutMs });
    if (!activeUpdate) {
      setUpdateState({ status: "upToDate", lastCheckedAt: new Date().toISOString(), update: undefined, download: undefined });
      scheduleAutoCheck();
      return;
    }
    validateUpdateResponse(activeUpdate);
    const metadata = updateMetadata(activeUpdate);
    autoDownload = config.autoDownload;
    setUpdateState({ status: "available", update: metadata, download: undefined, lastCheckedAt: new Date().toISOString(), dialogDismissed: autoDownload });
    scheduleAutoCheck();
  } catch (exception) {
    const message = exception instanceof Error ? exception.message : String(exception);
    const code: UpdateErrorCode = message.startsWith("INVALID_RESPONSE")
      ? "INVALID_RESPONSE"
      : message.startsWith("NO_UPDATE")
        ? "NO_UPDATE"
        : "CHECK_FAILED";
    const error = message.startsWith("SIGNATURE")
      ? friendlyError("SIGNATURE_INVALID", message)
      : errorFromException(exception, code);
    await releaseActiveUpdate();
    setUpdateState({ status: code === "NO_UPDATE" ? "upToDate" : "error", update: undefined, download: undefined, error, lastCheckedAt: new Date().toISOString(), dialogDismissed: !manual });
    scheduleAutoCheck();
  } finally {
    busy = false;
  }
  if (autoDownload) await downloadUpdate({ background: true });
}

async function releaseActiveUpdate(): Promise<void> {
  backgroundDownloadGeneration += 1;
  clearBackgroundDownloadTimer();
  const resource = activeUpdate;
  activeUpdate = null;
  if (resource) {
    try { await resource.close(); }
    catch { console.warn("[updater] Failed to close updater resource"); }
  }
}

export async function cancelUpdate(): Promise<void> {
  if (busy || getUpdateState().status === "downloaded") return;
  await releaseActiveUpdate();
  setUpdateState({ status: "idle", update: undefined, download: undefined, error: undefined });
}

export async function downloadUpdate({ background = false }: { background?: boolean } = {}): Promise<void> {
  const state = getUpdateState();
  if (!state.updaterAvailable || !activeUpdate || !state.update) return;
  if (busy) {
    setUpdateState({ error: friendlyError("UPDATE_IN_PROGRESS", "download busy") });
    return;
  }
  if (state.status === "downloaded" || state.status === "installing" || state.error?.code === "SIGNATURE_INVALID") return;
  if (updaterIsOffline()) {
    if (background) deferBackgroundDownload();
    setUpdateState({ error: friendlyError("OFFLINE", "offline") });
    return;
  }

  busy = true;
  const downloadGeneration = backgroundDownloadGeneration;
  try {
    clearBackgroundDownloadTimer();
    if (background) {
      if (!config.autoDownload) return;
      const allowed = await canStartBackgroundUpdateDownload();
      if (downloadGeneration !== backgroundDownloadGeneration) return;
      if (!allowed) {
        deferBackgroundDownload();
        return;
      }
      if (!config.autoDownload || !getUpdateState().updaterAvailable) return;
      if (updaterIsOffline()) { deferBackgroundDownload(); return; }
    }
    setUpdateState({ status: "downloading", error: undefined, dialogDismissed: background, download: { downloadedBytes: 0, totalBytes: 0, progress: 0 } });
    await activeUpdate.download((event) => {
      const previous = getUpdateState().download ?? { downloadedBytes: 0, totalBytes: 0, progress: 0 };
      if (event.event === "Started") {
        const totalBytes = Math.max(0, event.data.contentLength ?? 0);
        setUpdateState({ download: { ...previous, totalBytes } });
        return;
      }
      if (event.event !== "Progress") return;
      const downloadedBytes = previous.downloadedBytes + event.data.chunkLength;
      const totalBytes = previous.totalBytes;
      setUpdateState({
        download: {
          downloadedBytes,
          totalBytes,
          progress: totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0,
        },
      });
    });
    const progress = getUpdateState().download;
    setUpdateState({ status: "downloaded", error: undefined, download: progress ? { ...progress, progress: progress.totalBytes > 0 ? 100 : 0 } : undefined });
  } catch (exception) {
    const error = errorFromException(exception, "DOWNLOAD_FAILED");
    if (error.code === "SIGNATURE_INVALID") await releaseActiveUpdate();
    setUpdateState({ status: error.code === "SIGNATURE_INVALID" ? "error" : "available", download: undefined, error, dialogDismissed: background || state.dialogDismissed });
  } finally {
    busy = false;
  }
}

export async function installUpdate(): Promise<void> {
  const state = getUpdateState();
  if (busy) {
    setUpdateState({ error: friendlyError("UPDATE_IN_PROGRESS", "install busy") });
    return;
  }
  if (!state.updaterAvailable || !activeUpdate || state.status !== "downloaded" || state.error?.code === "SIGNATURE_INVALID") return;
  const blocker = activeUpdateActivity();
  if (blocker) {
    setUpdateState({
      status: "downloaded",
      error: {
        code: "UPDATE_IN_PROGRESS",
        message: `当前正在进行${blocker.description}，请结束后再更新。`,
      },
    });
    return;
  }

  busy = true;
  setUpdateState({ status: "installing", error: undefined });
  let restore: (() => void | Promise<void>) | undefined;
  try {
    const nativeBlocker = await nativeUpdateActivity();
    if (nativeBlocker) {
      setUpdateState({ status: "downloaded", error: { code: "UPDATE_IN_PROGRESS", message: `当前正在进行${nativeBlocker.description}，请结束后再更新。` } });
      return;
    }
    restore = await prepareUpdateInstall();
    const lateBlocker = activeUpdateActivity() ?? await nativeUpdateActivity();
    if (lateBlocker) {
      await restore?.();
      setUpdateState({ status: "downloaded", error: { code: "UPDATE_IN_PROGRESS", message: `当前正在进行${lateBlocker.description}，请结束后再更新。` } });
      return;
    }
    updateAppSettingsSection("updates", { pendingVersion: state.update?.version, pendingNotes: state.update?.notes });
    await activeUpdate.install({ restartAfterInstall: true });
  } catch (exception) {
    try { await restore?.(); }
    catch { console.warn("[updater] Failed to restore a prepared application resource"); }
    const error = errorFromException(exception, "INSTALL_FAILED");
    if (error.code === "SIGNATURE_INVALID") await releaseActiveUpdate();
    setUpdateState({ status: error.code === "SIGNATURE_INVALID" ? "error" : "downloaded", error });
  } finally {
    busy = false;
  }
}

export function dismissUpdateDialog(): void {
  setUpdateState({ dialogDismissed: true });
}

export function clearUpdateError(): void {
  setUpdateState({ error: undefined });
}
