import { invoke } from "@tauri-apps/api/core";
import {
  webGameBridge,
  type BridgeCapabilities,
  type ClientInstallationKind,
  type CollectedAccount,
  type GameClientState,
} from "@leaguerift/game-bridge";
import { runtimeWorkBudget } from "../performance/RuntimeWorkBudget";
import { isTauri, localApiBase, schedule } from "./runtime";

const localApiStatusFreshMs = 5_000;
let localApiStatusCache: { value: LocalApiStatus; expiresAt: number } | undefined;

/** 本地 API 运行状态摘要 */
export interface LocalApiStatus {
  state: "starting" | "ready" | "error";
  message: string;
}

/** 本机英雄联盟键位、游戏与鼠标设置快照 */
export interface LocalConfigSyncSnapshot {
  input: Record<string, unknown>;
  game: Record<string, unknown>;
  mouse?: { pointerSpeed: number; threshold1: number; threshold2: number; acceleration: number } | null;
  gameflowPhase: string;
  capturedAt: string;
}

/** 应用本地配置同步后生成的备份编号结果 */
export interface ConfigSyncApplyResult {
  backupId: string;
}

/** 查询本地 API 运行健康状态（带短时缓存） */
export async function getLocalApiStatus(): Promise<LocalApiStatus> {
  return schedule("local-api-status", async () => {
    const value = await loadLocalApiStatus();
    localApiStatusCache = { value, expiresAt: Date.now() + localApiStatusFreshMs };
    return value;
  }, "normal", {
    cache: () => {
      if (localApiStatusCache && localApiStatusCache.expiresAt > Date.now()) return localApiStatusCache.value;
      return undefined;
    },
  });
}

async function loadLocalApiStatus(): Promise<LocalApiStatus> {
  if (isTauri) {
    return invoke<LocalApiStatus>("get_local_api_status");
  }
  try {
    const response = await fetch(`${localApiBase}/health`, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return { state: "ready", message: "本地 API 已连接" };
  } catch {
    return { state: "error", message: "本地 API 未启动，请先运行 npm run api:dev" };
  }
}

/** 查询当前平台可用桥接能力 */
export async function getCapabilities(): Promise<BridgeCapabilities> {
  return schedule("bridge-capabilities", () => (isTauri
    ? invoke<BridgeCapabilities>("bridge_capabilities")
    : webGameBridge.capabilities()), "high");
}

/** 查询英雄联盟客户端连接与游戏阶段状态 */
export async function getClientState(): Promise<GameClientState> {
  const state = await schedule("client-state", () => (isTauri
    ? invoke<GameClientState>("get_client_state")
    : webGameBridge.getClientState()), "high");
  if (state.connectionStatus && state.connectionStatus !== "connected") runtimeWorkBudget.disconnect();
  const phase = state.connectionStatus === "connected" ? runtimeWorkBudget.getGameflowPhase() : undefined;
  if (phase) return { ...state, phase };
  return state;
}

/** 启动国服 TCLS 启动器 */
export async function launchTcls(): Promise<void> {
  if (!isTauri) {
    return webGameBridge.launchTcls();
  }
  await invoke("launch_tcls");
}

/** 启动 WeGame 客户端 */
export async function launchWeGame(): Promise<void> {
  if (!isTauri) {
    return webGameBridge.launchWeGame();
  }
  await invoke("launch_wegame");
}

/** 启动 Riot Client 启动器 */
export async function launchRiotClient(): Promise<void> {
  if (!isTauri) {
    return webGameBridge.launchRiotClient();
  }
  await invoke("launch_riot_client");
}

/** 按安装类型分发启动对应官方客户端 */
export async function launchClientInstallation(kind: ClientInstallationKind): Promise<void> {
  if (kind === "tcls") return launchTcls();
  if (kind === "riot") return launchRiotClient();
  return launchWeGame();
}

/** 连接到指定进程号的英雄联盟客户端 */
export async function connectLeagueClient(pid: number): Promise<void> {
  if (!isTauri) {
    return webGameBridge.connectLeagueClient(pid);
  }
  await invoke("connect_league_client", { pid });
}

/** 重启本机英雄联盟客户端 UX 界面进程 */
export async function restartLeagueUx(): Promise<void> {
  if (!isTauri) {
    throw new Error("重启客户端 UX 仅在 Windows 桌面端可用");
  }
  await invoke("restart_league_ux");
}

/** 读取本机英雄联盟游戏配置文件快照 */
export async function readLocalConfigSync(): Promise<LocalConfigSyncSnapshot> {
  if (!isTauri) throw new Error("配置云同步需要使用 LeagueRift Windows 桌面端");
  return invoke<LocalConfigSyncSnapshot>("config_sync_read_local");
}

/** 获取当前设备名称用于配置同步标识 */
export async function getConfigSyncDeviceName(): Promise<string> {
  if (!isTauri) return navigator.platform || "Windows 电脑";
  return invoke<string>("config_sync_device_name");
}

/** 将云端配置快照写入本机英雄联盟配置文件并自动备份 */
export async function applyLocalConfigSync(request: {
  input?: Record<string, unknown>;
  game?: Record<string, unknown>;
  mouse?: { pointerSpeed: number; threshold1: number; threshold2: number; acceleration: number };
}): Promise<ConfigSyncApplyResult> {
  if (!isTauri) throw new Error("配置云同步需要使用 LeagueRift Windows 桌面端");
  return invoke<ConfigSyncApplyResult>("config_sync_apply_local", { request });
}

/** 按备份编号恢复本地游戏配置文件 */
export async function restoreLocalConfigSyncBackup(backupId: string): Promise<void> {
  if (!isTauri) throw new Error("配置云同步需要使用 LeagueRift Windows 桌面端");
  await invoke("config_sync_restore_backup", { backupId });
}

/** 更新桌面端窗口关闭按钮行为策略 */
export async function setDesktopCloseStrategy(strategy: string): Promise<void> {
  if (!isTauri) return;
  await invoke("set_close_strategy", { strategy });
}

/** 响应桌面端关闭确认弹窗选择 */
export async function respondDesktopCloseRequest(minimizeToTray: boolean): Promise<void> {
  if (!isTauri) return;
  await invoke("respond_close_request", { minimizeToTray });
}

/** 采集当前登录召唤师的脱敏账号与排位快照 */
export async function collectCurrentAccount(): Promise<CollectedAccount> {
  if (!isTauri) {
    return webGameBridge.collectCurrentAccount();
  }
  return invoke<CollectedAccount>("collect_current_account");
}
