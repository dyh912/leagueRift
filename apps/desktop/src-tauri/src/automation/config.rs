use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

pub const MAX_PRIORITY_CHAMPIONS: usize = 20;
pub const MAX_DELAY_SECONDS: u8 = 10;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationConfig {
    #[serde(default)]
    pub auto_accept_enabled: bool,
    #[serde(default = "default_delay_seconds")]
    pub auto_accept_delay_seconds: u8,
    #[serde(default)]
    pub auto_play_again_enabled: bool,
    #[serde(default)]
    pub auto_pick_enabled: bool,
    #[serde(default)]
    pub auto_pick_champions: Vec<i64>,
    #[serde(default = "default_delay_seconds")]
    pub auto_pick_delay_seconds: u8,
    #[serde(default)]
    pub auto_pick_lock_immediately: bool,
    #[serde(default)]
    pub auto_ban_enabled: bool,
    #[serde(default)]
    pub auto_ban_champions: Vec<i64>,
    #[serde(default = "default_delay_seconds")]
    pub auto_ban_delay_seconds: u8,
    #[serde(default)]
    pub auto_ban_lock_immediately: bool,
    #[serde(default = "default_true")]
    pub auto_ban_avoid_teammate_intent: bool,
    #[serde(default)]
    pub aram_bench_swap_enabled: bool,
    #[serde(default)]
    pub aram_bench_champions: Vec<i64>,
    #[serde(default = "default_delay_seconds")]
    pub aram_bench_grab_delay_seconds: u8,
    #[serde(default = "default_true")]
    pub skip_custom_games: bool,
}

fn default_delay_seconds() -> u8 {
    1
}

fn default_true() -> bool {
    true
}

impl Default for AutomationConfig {
    fn default() -> Self {
        Self {
            auto_accept_enabled: false,
            auto_accept_delay_seconds: 1,
            auto_play_again_enabled: false,
            auto_pick_enabled: false,
            auto_pick_champions: Vec::new(),
            auto_pick_delay_seconds: 1,
            auto_pick_lock_immediately: false,
            auto_ban_enabled: false,
            auto_ban_champions: Vec::new(),
            auto_ban_delay_seconds: 1,
            auto_ban_lock_immediately: false,
            auto_ban_avoid_teammate_intent: true,
            aram_bench_swap_enabled: false,
            aram_bench_champions: Vec::new(),
            aram_bench_grab_delay_seconds: 1,
            skip_custom_games: true,
        }
    }
}

impl AutomationConfig {
    pub fn normalized(mut self) -> Self {
        self.auto_accept_delay_seconds = self.auto_accept_delay_seconds.min(MAX_DELAY_SECONDS);
        self.auto_pick_delay_seconds = self.auto_pick_delay_seconds.min(MAX_DELAY_SECONDS);
        self.auto_ban_delay_seconds = self.auto_ban_delay_seconds.min(MAX_DELAY_SECONDS);
        self.aram_bench_grab_delay_seconds =
            self.aram_bench_grab_delay_seconds.min(MAX_DELAY_SECONDS);
        self.auto_pick_champions = sanitize_champion_list(&self.auto_pick_champions);
        self.auto_ban_champions = sanitize_champion_list(&self.auto_ban_champions);
        self.aram_bench_champions = sanitize_champion_list(&self.aram_bench_champions);
        self
    }
}

fn sanitize_champion_list(ids: &[i64]) -> Vec<i64> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for &id in ids {
        if id > 0 && id < 60_000 && seen.insert(id) {
            result.push(id);
            if result.len() >= MAX_PRIORITY_CHAMPIONS {
                break;
            }
        }
    }
    result
}

pub fn config_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("automation-config.json")
}

pub fn load_config(path: &Path) -> AutomationConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return AutomationConfig::default();
    };
    serde_json::from_str::<AutomationConfig>(&raw)
        .map(AutomationConfig::normalized)
        .unwrap_or_default()
}

pub fn save_config(path: &Path, config: &AutomationConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let serialized = serde_json::to_string_pretty(config).map_err(|error| error.to_string())?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serialized).map_err(|error| error.to_string())?;
    fs::rename(&temp, path)
        .or_else(|_| {
            let _ = fs::remove_file(path);
            fs::rename(&temp, path)
        })
        .map_err(|error| error.to_string())
}
