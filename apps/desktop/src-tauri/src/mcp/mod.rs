pub mod config;
pub mod http_server;
pub mod protocol;
pub mod tools;

use config::{
    McpConfigPatch, McpServerConfig, config_path, generate_auth_token, load_config, save_config,
};
use http_server::{RunningMcpServer, spawn_mcp_http_server};
use serde::Serialize;
use serde_json::Value;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, Emitter};
use tools::{McpToolDefinition, execute_tool, list_tools};

const MAX_RECENT_CALLS: usize = 20;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpCallLogEntry {
    pub timestamp: i64,
    pub method: String,
    pub ok: bool,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerStatus {
    pub running: bool,
    pub endpoint_url: String,
    pub bound_port: Option<u16>,
    pub last_error: Option<String>,
    pub request_count: u64,
    pub recent_calls: Vec<McpCallLogEntry>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerSnapshot {
    pub config: McpServerConfig,
    pub status: McpServerStatus,
    pub tools: Vec<McpToolDefinition>,
}

struct McpRuntime {
    config_file: PathBuf,
    status: McpServerStatus,
    server: Option<RunningMcpServer>,
}

pub struct McpServerState {
    config: Arc<Mutex<McpServerConfig>>,
    runtime: Arc<Mutex<McpRuntime>>,
}

impl McpServerState {
    pub fn open(app_data_dir: &std::path::Path) -> Self {
        let path = config_path(app_data_dir);
        let cfg = load_config(&path);
        let endpoint_url = cfg.endpoint_url();
        Self {
            config: Arc::new(Mutex::new(cfg)),
            runtime: Arc::new(Mutex::new(McpRuntime {
                config_file: path,
                status: McpServerStatus {
                    endpoint_url,
                    ..Default::default()
                },
                server: None,
            })),
        }
    }

    pub fn snapshot(&self) -> McpServerSnapshot {
        let cfg = self.config.lock().map(|c| c.clone()).unwrap_or_default();
        let status = self
            .runtime
            .lock()
            .map(|rt| {
                let mut st = rt.status.clone();
                st.endpoint_url = cfg.endpoint_url();
                st
            })
            .unwrap_or_default();
        let tools = list_tools(&cfg);
        McpServerSnapshot {
            config: cfg,
            status,
            tools,
        }
    }

    pub fn stop(&self) {
        if let Ok(mut rt) = self.runtime.lock() {
            if let Some(running) = rt.server.take() {
                running.shutdown();
            }
            rt.status.running = false;
            rt.status.bound_port = None;
        }
    }

    fn emit_snapshot(&self, app: &AppHandle) {
        let _ = app.emit("mcp://state", self.snapshot());
    }

    pub async fn sync_server(&self, app: AppHandle) {
        let cfg = match self.config.lock() {
            Ok(c) => c.clone(),
            Err(_) => return,
        };

        // 判断是否需要重启服务
        let already_matching = self
            .runtime
            .lock()
            .map(|rt| {
                if cfg.enabled {
                    rt.status.running && rt.status.bound_port == Some(cfg.port)
                } else {
                    !rt.status.running
                }
            })
            .unwrap_or(false);

        if already_matching {
            self.emit_snapshot(&app);
            return;
        }

        // 绑定新端口前先停止旧实例
        self.stop();

        if !cfg.enabled {
            if let Ok(mut rt) = self.runtime.lock() {
                rt.status.last_error = None;
            }
            self.emit_snapshot(&app);
            return;
        }

        let runtime_ref = Arc::clone(&self.runtime);
        let app_for_cb = app.clone();
        let config_ref_for_cb = Arc::clone(&self.config);
        let on_request = Arc::new(move |method: &str, ok: bool| {
            let snapshot_opt = if let Ok(mut rt) = runtime_ref.lock() {
                rt.status.request_count = rt.status.request_count.saturating_add(1);
                rt.status.recent_calls.insert(
                    0,
                    McpCallLogEntry {
                        timestamp: chrono::Utc::now().timestamp_millis(),
                        method: method.to_owned(),
                        ok,
                    },
                );
                rt.status.recent_calls.truncate(MAX_RECENT_CALLS);
                config_ref_for_cb.lock().ok().map(|c| McpServerSnapshot {
                    config: c.clone(),
                    status: rt.status.clone(),
                    tools: list_tools(&c),
                })
            } else {
                None
            };
            if let Some(snap) = snapshot_opt {
                let _ = app_for_cb.emit("mcp://state", snap);
            }
        });

        match spawn_mcp_http_server(
            cfg.port,
            Some(app.clone()),
            Arc::clone(&self.config),
            Some(on_request),
        )
        .await
        {
            Ok(running) => {
                if let Ok(mut rt) = self.runtime.lock() {
                    rt.status.running = true;
                    rt.status.bound_port = Some(running.bound_port);
                    rt.status.last_error = None;
                    rt.server = Some(running);
                }
            }
            Err(err) => {
                if let Ok(mut rt) = self.runtime.lock() {
                    rt.status.running = false;
                    rt.status.bound_port = None;
                    rt.status.last_error = Some(err);
                }
            }
        }
        self.emit_snapshot(&app);
    }
}

#[tauri::command]
pub fn mcp_get_state(state: tauri::State<'_, McpServerState>) -> McpServerSnapshot {
    state.snapshot()
}

#[tauri::command]
pub async fn mcp_update_config(
    app: AppHandle,
    state: tauri::State<'_, McpServerState>,
    patch: McpConfigPatch,
) -> Result<McpServerSnapshot, String> {
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "MCP 配置锁不可用".to_owned())?;
        let next = cfg.apply_patch(patch)?;
        let path = state
            .runtime
            .lock()
            .map(|rt| rt.config_file.clone())
            .map_err(|_| "MCP 运行时锁不可用".to_owned())?;
        save_config(&path, &next)?;
        *cfg = next;
    }
    state.sync_server(app).await;
    Ok(state.snapshot())
}

#[tauri::command]
pub fn mcp_regenerate_token(
    app: AppHandle,
    state: tauri::State<'_, McpServerState>,
) -> Result<McpServerSnapshot, String> {
    {
        let mut cfg = state
            .config
            .lock()
            .map_err(|_| "MCP 配置锁不可用".to_owned())?;
        let mut next = cfg.clone();
        next.auth_token = generate_auth_token();
        let path = state
            .runtime
            .lock()
            .map(|rt| rt.config_file.clone())
            .map_err(|_| "MCP 运行时锁不可用".to_owned())?;
        save_config(&path, &next)?;
        *cfg = next;
    }
    state.emit_snapshot(&app);
    Ok(state.snapshot())
}

#[tauri::command]
pub async fn mcp_test_tool(
    app: AppHandle,
    state: tauri::State<'_, McpServerState>,
    name: String,
    arguments: Option<Value>,
) -> Result<Value, String> {
    let cfg = state
        .config
        .lock()
        .map(|c| c.clone())
        .map_err(|_| "MCP 配置锁不可用".to_owned())?;
    let args = arguments.unwrap_or_else(|| serde_json::json!({}));
    execute_tool(Some(&app), &cfg, name.trim(), &args).await
}
