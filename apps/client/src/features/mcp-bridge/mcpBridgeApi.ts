import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface McpServerConfig {
  enabled: boolean;
  port: number;
  requireAuth: boolean;
  authToken: string;
  allowLiveClient: boolean;
  allowSgpHistory: boolean;
}

export interface McpConfigPatch {
  enabled?: boolean;
  port?: number;
  requireAuth?: boolean;
  allowLiveClient?: boolean;
  allowSgpHistory?: boolean;
}

export interface McpCallLogEntry {
  timestamp: number;
  method: string;
  ok: boolean;
}

export interface McpServerStatus {
  running: boolean;
  endpointUrl: string;
  boundPort: number | null;
  lastError: string | null;
  requestCount: number;
  recentCalls: McpCallLogEntry[];
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface McpServerSnapshot {
  config: McpServerConfig;
  status: McpServerStatus;
  tools: McpToolDefinition[];
}

const DEFAULT_TOOLS: McpToolDefinition[] = [
  { name: "get_client_status", description: "读取本机英雄联盟客户端运行状态与 LCU 连接情况（只读）。", inputSchema: {} },
  { name: "get_current_account", description: "读取当前登录召唤师身份与排位段位（只读）。", inputSchema: {} },
  { name: "get_current_game", description: "读取当前选人或对局双方阵容与组排快照（只读）。", inputSchema: {} },
  { name: "get_match_history", description: "通过 LCU/SGP 查询近期战绩列表（只读）。", inputSchema: {} },
  { name: "get_match_detail", description: "读取指定对局核心数据（可选时间线，只读）。", inputSchema: {} },
  { name: "get_match_review_digest", description: "提取带 10/14 分钟对位差与死亡账本时间戳的结构化复盘摘要（只读）。", inputSchema: {} },
  { name: "search_player", description: "按 Riot ID 查询玩家资料与段位（只读）。", inputSchema: {} },
  { name: "get_live_game_telemetry", description: "读取局内 127.0.0.1:2999 Live Client 实时遥测（只读）。", inputSchema: {} },
  { name: "list_saved_players", description: "读取本机 SQLite 已标记玩家备注（只读）。", inputSchema: {} },
];

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let memorySnapshot: McpServerSnapshot = {
  config: {
    enabled: false,
    port: 17891,
    requireAuth: true,
    authToken: "preview-only-desktop-generated-token",
    allowLiveClient: true,
    allowSgpHistory: true,
  },
  status: {
    running: false,
    endpointUrl: "http://127.0.0.1:17891/mcp",
    boundPort: null,
    lastError: null,
    requestCount: 0,
    recentCalls: [],
  },
  tools: DEFAULT_TOOLS,
};

function filteredPreviewTools(config: McpServerConfig): McpToolDefinition[] {
  return DEFAULT_TOOLS.filter((tool) => {
    if (!config.allowLiveClient && tool.name === "get_live_game_telemetry") return false;
    if (!config.allowSgpHistory && ["get_match_history", "get_match_detail", "get_match_review_digest", "search_player"].includes(tool.name)) {
      return false;
    }
    return true;
  });
}

export function resetMcpMemorySnapshotForTest(): void {
  memorySnapshot = {
    config: {
      enabled: false,
      port: 17891,
      requireAuth: true,
      authToken: "preview-only-desktop-generated-token",
      allowLiveClient: true,
      allowSgpHistory: true,
    },
    status: {
      running: false,
      endpointUrl: "http://127.0.0.1:17891/mcp",
      boundPort: null,
      lastError: null,
      requestCount: 0,
      recentCalls: [],
    },
    tools: DEFAULT_TOOLS,
  };
}

export async function getMcpState(): Promise<McpServerSnapshot> {
  if (!isTauriRuntime()) return memorySnapshot;
  return invoke<McpServerSnapshot>("mcp_get_state");
}

export async function updateMcpConfig(patch: McpConfigPatch): Promise<McpServerSnapshot> {
  if (!isTauriRuntime()) {
    const port = patch.port !== undefined ? Math.max(1024, Math.min(65535, Math.trunc(patch.port))) : memorySnapshot.config.port;
    const nextConfig: McpServerConfig = {
      ...memorySnapshot.config,
      ...patch,
      port,
    };
    memorySnapshot = {
      config: nextConfig,
      status: {
        ...memorySnapshot.status,
        running: nextConfig.enabled,
        boundPort: nextConfig.enabled ? nextConfig.port : null,
        endpointUrl: `http://127.0.0.1:${nextConfig.port}/mcp`,
        lastError: null,
      },
      tools: filteredPreviewTools(nextConfig),
    };
    return memorySnapshot;
  }
  return invoke<McpServerSnapshot>("mcp_update_config", { patch });
}

export async function regenerateMcpToken(): Promise<McpServerSnapshot> {
  if (!isTauriRuntime()) {
    const nextToken = `preview-token-${Math.random().toString(16).slice(2, 18)}`;
    memorySnapshot = {
      ...memorySnapshot,
      config: { ...memorySnapshot.config, authToken: nextToken },
    };
    return memorySnapshot;
  }
  return invoke<McpServerSnapshot>("mcp_regenerate_token");
}

export async function testMcpTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  if (!isTauriRuntime()) {
    return {
      preview: true,
      tool: name,
      message: "当前为非桌面预览模式；在 LeagueRift 桌面端将直接调用本机 Rust LCU/SGP 桥接。",
    };
  }
  return invoke<unknown>("mcp_test_tool", { name, arguments: args });
}

export function subscribeMcpState(onChange: (snapshot: McpServerSnapshot) => void): () => void {
  if (!isTauriRuntime()) return () => {};
  let active = true;
  let unlisten: (() => void) | null = null;
  void listen<McpServerSnapshot>("mcp://state", (event) => {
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

export function buildMcpClientConfigJson(config: McpServerConfig): string {
  const serverEntry: Record<string, unknown> = {
    type: "http",
    url: `http://127.0.0.1:${config.port}/mcp`,
  };
  if (config.requireAuth) {
    serverEntry.headers = {
      Authorization: `Bearer ${config.authToken}`,
    };
  }
  return JSON.stringify(
    {
      mcpServers: {
        "leaguerift-local": serverEntry,
      },
    },
    null,
    2,
  );
}

export function buildClaudeCodeCommand(config: McpServerConfig): string {
  const url = `http://127.0.0.1:${config.port}/mcp`;
  if (config.requireAuth) {
    return `claude mcp add --transport http leaguerift-local ${url} --header "Authorization: Bearer ${config.authToken}"`;
  }
  return `claude mcp add --transport http leaguerift-local ${url}`;
}
