import { useEffect, useState } from "react";
import {
  buildClaudeCodeCommand,
  buildMcpClientConfigJson,
  getMcpState,
  regenerateMcpToken,
  subscribeMcpState,
  testMcpTool,
  updateMcpConfig,
  type McpConfigPatch,
  type McpServerSnapshot,
} from "./mcpBridgeApi";
import "./McpBridgeToolPanel.css";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function McpBridgeToolPanel({ onNotice }: { onNotice?: (message: string) => void }) {
  const [snapshot, setSnapshot] = useState<McpServerSnapshot | null>(null);
  const [portInput, setPortInput] = useState("17891");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [testPreview, setTestPreview] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getMcpState().then((data) => {
      if (!active) return;
      setSnapshot(data);
      setPortInput(String(data.config.port));
    });
    const unlisten = subscribeMcpState((next) => {
      if (!active) return;
      setSnapshot(next);
      setPortInput(String(next.config.port));
    });
    return () => {
      active = false;
      unlisten();
    };
  }, []);

  const applyPatch = async (patch: McpConfigPatch, message?: string) => {
    setSaving(true);
    try {
      const next = await updateMcpConfig(patch);
      setSnapshot(next);
      setPortInput(String(next.config.port));
      if (message) onNotice?.(message);
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "更新 MCP 配置失败");
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateToken = async () => {
    setSaving(true);
    try {
      const next = await regenerateMcpToken();
      setSnapshot(next);
      onNotice?.("已重置本地 MCP 访问令牌");
    } catch (error) {
      onNotice?.(error instanceof Error ? error.message : "重置令牌失败");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyJson = async () => {
    if (!snapshot) return;
    const ok = await copyText(buildMcpClientConfigJson(snapshot.config));
    onNotice?.(ok ? "已复制 MCP JSON 配置（可用于 Cursor / 通用客户端）" : "复制失败，请手动选中复制");
  };

  const handleCopyClaude = async () => {
    if (!snapshot) return;
    const ok = await copyText(buildClaudeCodeCommand(snapshot.config));
    onNotice?.(ok ? "已复制 Claude Code 接入命令" : "复制失败，请手动选中复制");
  };

  const handleTestClientStatus = async () => {
    setTesting(true);
    try {
      const result = await testMcpTool("get_client_status", {});
      setTestPreview(JSON.stringify(result, null, 2));
      onNotice?.("MCP 工具自检完成（get_client_status）");
    } catch (error) {
      setTestPreview(error instanceof Error ? error.message : String(error));
    } finally {
      setTesting(false);
    }
  };

  const config = snapshot?.config;
  const status = snapshot?.status;

  return (
    <div className="mcp-bridge-panel">
      <div className="tools-page-card-heading">
        <div>
          <span className="tools-page-card-index">TOOL 05 · LOCAL MCP</span>
          <h2>本机 LCU / SGP MCP 服务</h2>
        </div>
        <span className="tools-page-card-status">
          {status?.running ? `运行中 :${status.boundPort ?? config?.port}` : "未启动"}
        </span>
      </div>

      <p>
        通过标准 MCP Streamable HTTP（仅监听 <code>127.0.0.1</code> + 只读工具 + Bearer 鉴权），让 Claude Code、Cursor、OpenClaw 等外部 AI Agent 直接读取本机英雄联盟客户端状态、SGP 战绩与结构化复盘摘要。
      </p>

      {status?.lastError && <div className="mcp-bridge-error">启动异常：{status.lastError}</div>}

      <div className="mcp-bridge-group">
        <h3 className="mcp-bridge-group-title">服务开关与安全策略</h3>
        <div className="mcp-bridge-row">
          <label className="mcp-bridge-check">
            <input
              type="checkbox"
              checked={Boolean(config?.enabled)}
              disabled={saving || !config}
              onChange={(event) =>
                void applyPatch(
                  { enabled: event.target.checked },
                  event.target.checked ? "已启动本机 MCP 服务" : "已停止本机 MCP 服务",
                )
              }
            />
            启用本机 MCP 服务（仅回环 127.0.0.1）
          </label>
          <div className="mcp-bridge-inline-field">
            <label htmlFor="mcp-port-input">端口</label>
            <input
              id="mcp-port-input"
              className="mcp-bridge-port"
              type="number"
              min={1024}
              max={65535}
              value={portInput}
              disabled={saving || !config}
              onChange={(event) => setPortInput(event.target.value)}
            />
            <button
              type="button"
              className="mcp-bridge-btn"
              disabled={saving || !config}
              onClick={() => {
                const parsed = Number(portInput);
                if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
                  onNotice?.("端口需在 1024 - 65535 之间");
                  return;
                }
                void applyPatch({ port: parsed }, `已应用 MCP 端口 ${parsed}`);
              }}
            >
              应用端口
            </button>
          </div>
        </div>

        <div className="mcp-bridge-row">
          <label className="mcp-bridge-check">
            <input
              type="checkbox"
              checked={Boolean(config?.requireAuth)}
              disabled={saving || !config}
              onChange={(event) => void applyPatch({ requireAuth: event.target.checked })}
            />
            强制 Bearer Token 鉴权（推荐）
          </label>
          <label className="mcp-bridge-check">
            <input
              type="checkbox"
              checked={Boolean(config?.allowSgpHistory)}
              disabled={saving || !config}
              onChange={(event) => void applyPatch({ allowSgpHistory: event.target.checked })}
            />
            开放 SGP 战绩与复盘摘要
          </label>
          <label className="mcp-bridge-check">
            <input
              type="checkbox"
              checked={Boolean(config?.allowLiveClient)}
              disabled={saving || !config}
              onChange={(event) => void applyPatch({ allowLiveClient: event.target.checked })}
            />
            开放局内 Live Client 遥测
          </label>
        </div>

        {config && (
          <div className="mcp-bridge-endpoint-box">
            <span>{status?.endpointUrl ?? `http://127.0.0.1:${config.port}/mcp`}</span>
            <span className="mcp-bridge-meta">
              已处理请求：{status?.requestCount ?? 0} · 工具数：{snapshot?.tools.length ?? 0}
            </span>
          </div>
        )}

        <div className="mcp-bridge-actions">
          <button type="button" className="mcp-bridge-btn mcp-bridge-btn-primary" disabled={!config} onClick={() => void handleCopyClaude()}>
            复制 Claude Code 命令
          </button>
          <button type="button" className="mcp-bridge-btn" disabled={!config} onClick={() => void handleCopyJson()}>
            复制 MCP JSON 配置
          </button>
          <button type="button" className="mcp-bridge-btn" disabled={saving || !config} onClick={() => void handleRegenerateToken()}>
            重置访问令牌
          </button>
          <button type="button" className="mcp-bridge-btn" disabled={testing || !config} onClick={() => void handleTestClientStatus()}>
            {testing ? "自检中..." : "自检工具调用"}
          </button>
          <button type="button" className="mcp-bridge-btn" onClick={() => setShowTools((prev) => !prev)}>
            {showTools ? "收起工具清单" : `查看工具清单（${snapshot?.tools.length ?? 0}）`}
          </button>
        </div>

        {config && (
          <pre className="mcp-bridge-code" aria-label="MCP 客户端接入配置">
            {buildMcpClientConfigJson(config)}
          </pre>
        )}
      </div>

      {showTools && snapshot && (
        <div className="mcp-bridge-group">
          <h3 className="mcp-bridge-group-title">已暴露的只读 MCP 工具</h3>
          <div className="mcp-bridge-tools-grid">
            {snapshot.tools.map((tool) => (
              <div className="mcp-bridge-tool-item" key={tool.name}>
                <span className="mcp-bridge-tool-name">{tool.name}</span>
                <span className="mcp-bridge-tool-desc">{tool.description}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {testPreview && (
        <div className="mcp-bridge-group">
          <h3 className="mcp-bridge-group-title">自检返回结果（get_client_status）</h3>
          <pre className="mcp-bridge-code">{testPreview}</pre>
        </div>
      )}
    </div>
  );
}
