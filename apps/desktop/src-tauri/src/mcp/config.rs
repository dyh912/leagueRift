use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};

pub const DEFAULT_MCP_PORT: u16 = 17891;
pub const MIN_MCP_PORT: u16 = 1024;
pub const MAX_MCP_PORT: u16 = 65535;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_port")]
    pub port: u16,
    #[serde(default = "default_true")]
    pub require_auth: bool,
    #[serde(default = "generate_auth_token")]
    pub auth_token: String,
    #[serde(default = "default_true")]
    pub allow_live_client: bool,
    #[serde(default = "default_true")]
    pub allow_sgp_history: bool,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConfigPatch {
    pub enabled: Option<bool>,
    pub port: Option<u16>,
    pub require_auth: Option<bool>,
    pub allow_live_client: Option<bool>,
    pub allow_sgp_history: Option<bool>,
}

fn default_port() -> u16 {
    DEFAULT_MCP_PORT
}

fn default_true() -> bool {
    true
}

pub fn generate_auth_token() -> String {
    let rng = SystemRandom::new();
    let mut bytes = [0u8; 24];
    if rng.fill(&mut bytes).is_ok() {
        let mut out = String::with_capacity(bytes.len() * 2);
        for b in bytes {
            out.push_str(&format!("{b:02x}"));
        }
        return out;
    }
    uuid::Uuid::new_v4().simple().to_string()
}

impl Default for McpServerConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_MCP_PORT,
            require_auth: true,
            auth_token: generate_auth_token(),
            allow_live_client: true,
            allow_sgp_history: true,
        }
    }
}

impl McpServerConfig {
    pub fn normalized(mut self) -> Self {
        if self.port < MIN_MCP_PORT {
            self.port = DEFAULT_MCP_PORT;
        }
        if self.auth_token.trim().len() < 16 {
            self.auth_token = generate_auth_token();
        } else {
            self.auth_token = self.auth_token.trim().chars().take(128).collect();
        }
        self
    }

    pub fn apply_patch(&self, patch: McpConfigPatch) -> Result<Self, String> {
        let mut next = self.clone();
        if let Some(enabled) = patch.enabled {
            next.enabled = enabled;
        }
        if let Some(port) = patch.port {
            if port < MIN_MCP_PORT {
                return Err(format!(
                    "端口号必须在 {MIN_MCP_PORT} 到 {MAX_MCP_PORT} 之间"
                ));
            }
            next.port = port;
        }
        if let Some(require_auth) = patch.require_auth {
            next.require_auth = require_auth;
        }
        if let Some(allow_live) = patch.allow_live_client {
            next.allow_live_client = allow_live;
        }
        if let Some(allow_sgp) = patch.allow_sgp_history {
            next.allow_sgp_history = allow_sgp;
        }
        Ok(next.normalized())
    }

    pub fn endpoint_url(&self) -> String {
        format!("http://127.0.0.1:{}/mcp", self.port)
    }
}

pub fn constant_time_token_eq(expected: &str, provided: &str) -> bool {
    let expected = expected.as_bytes();
    let provided = provided.as_bytes();
    if expected.is_empty() || expected.len() != provided.len() {
        return false;
    }
    let mut diff = 0u8;
    for (a, b) in expected.iter().zip(provided.iter()) {
        diff |= a ^ b;
    }
    diff == 0
}

pub fn is_allowed_origin(origin: Option<&str>) -> bool {
    let Some(raw) = origin.map(str::trim).filter(|s| !s.is_empty()) else {
        return true;
    };
    let lower = raw.to_ascii_lowercase();
    let allowed_prefixes = [
        "http://localhost",
        "https://localhost",
        "http://127.0.0.1",
        "https://127.0.0.1",
        "http://[::1]",
        "https://[::1]",
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
    ];
    for prefix in allowed_prefixes {
        if lower == prefix || lower.starts_with(&format!("{prefix}:")) {
            return true;
        }
    }
    false
}

pub fn config_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("mcp-config.json")
}

pub fn load_config(path: &Path) -> McpServerConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        let cfg = McpServerConfig::default();
        let _ = save_config(path, &cfg);
        return cfg;
    };
    serde_json::from_str::<McpServerConfig>(&raw)
        .map(McpServerConfig::normalized)
        .unwrap_or_default()
}

pub fn save_config(path: &Path, config: &McpServerConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("创建 MCP 配置目录失败: {error}"))?;
    }
    let payload = serde_json::to_string_pretty(config)
        .map_err(|error| format!("序列化 MCP 配置失败: {error}"))?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, payload).map_err(|error| format!("写入 MCP 配置失败: {error}"))?;
    fs::rename(&temp, path).map_err(|error| format!("保存 MCP 配置失败: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_loopback_origin_and_constant_time_token() {
        assert!(is_allowed_origin(None));
        assert!(is_allowed_origin(Some("http://127.0.0.1:4173")));
        assert!(is_allowed_origin(Some("http://localhost:3000")));
        assert!(is_allowed_origin(Some("http://tauri.localhost")));
        assert!(!is_allowed_origin(Some("https://evil.example")));
        assert!(!is_allowed_origin(Some("http://127.0.0.1.evil.com")));

        assert!(constant_time_token_eq(
            "abc1234567890123",
            "abc1234567890123"
        ));
        assert!(!constant_time_token_eq(
            "abc1234567890123",
            "abc1234567890124"
        ));
        assert!(!constant_time_token_eq("", ""));
    }
}
