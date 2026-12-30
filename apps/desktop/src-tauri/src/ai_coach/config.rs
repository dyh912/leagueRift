use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};

const MAX_BASE_URL_LEN: usize = 256;
const MAX_MODEL_LEN: usize = 128;
const MAX_API_KEY_LEN: usize = 512;

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCoachConfig {
    #[serde(default = "default_provider_preset")]
    pub provider_preset: String,
    #[serde(default = "default_base_url")]
    pub base_url: String,
    #[serde(default = "default_model")]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default = "default_persona")]
    pub persona: String,
    #[serde(default = "default_timeout_seconds")]
    pub timeout_seconds: u64,
    #[serde(default)]
    pub voice_coach_enabled: bool,
    #[serde(default = "default_true")]
    pub voice_tts_enabled: bool,
    #[serde(default = "default_voice_rate")]
    pub voice_rate: f32,
    #[serde(default = "default_voice_volume")]
    pub voice_volume: f32,
    #[serde(default = "default_poll_interval_ms")]
    pub live_poll_interval_ms: u64,
    #[serde(default = "default_true")]
    pub cue_objectives_enabled: bool,
    #[serde(default = "default_true")]
    pub cue_cs_pace_enabled: bool,
    #[serde(default = "default_true")]
    pub cue_death_review_enabled: bool,
    #[serde(default)]
    pub cue_death_use_llm: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCoachPublicConfig {
    pub provider_preset: String,
    pub base_url: String,
    pub model: String,
    pub has_api_key: bool,
    pub api_key_masked: String,
    pub persona: String,
    pub timeout_seconds: u64,
    pub voice_coach_enabled: bool,
    pub voice_tts_enabled: bool,
    pub voice_rate: f32,
    pub voice_volume: f32,
    pub live_poll_interval_ms: u64,
    pub cue_objectives_enabled: bool,
    pub cue_cs_pace_enabled: bool,
    pub cue_death_review_enabled: bool,
    pub cue_death_use_llm: bool,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCoachConfigPatch {
    pub provider_preset: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    /// None 表示保留现有值；Some("") 表示清空；Some(val) 表示替换
    pub api_key: Option<String>,
    pub clear_api_key: Option<bool>,
    pub persona: Option<String>,
    pub timeout_seconds: Option<u64>,
    pub voice_coach_enabled: Option<bool>,
    pub voice_tts_enabled: Option<bool>,
    pub voice_rate: Option<f32>,
    pub voice_volume: Option<f32>,
    pub live_poll_interval_ms: Option<u64>,
    pub cue_objectives_enabled: Option<bool>,
    pub cue_cs_pace_enabled: Option<bool>,
    pub cue_death_review_enabled: Option<bool>,
    pub cue_death_use_llm: Option<bool>,
}

fn default_provider_preset() -> String {
    "deepseek".to_owned()
}

fn default_base_url() -> String {
    "https://api.deepseek.com/v1".to_owned()
}

fn default_model() -> String {
    "deepseek-chat".to_owned()
}

fn default_persona() -> String {
    "analyst".to_owned()
}

fn default_timeout_seconds() -> u64 {
    25
}

fn default_voice_rate() -> f32 {
    1.05
}

fn default_voice_volume() -> f32 {
    0.85
}

fn default_poll_interval_ms() -> u64 {
    2_000
}

fn default_true() -> bool {
    true
}

impl Default for AiCoachConfig {
    fn default() -> Self {
        Self {
            provider_preset: default_provider_preset(),
            base_url: default_base_url(),
            model: default_model(),
            api_key: String::new(),
            persona: default_persona(),
            timeout_seconds: default_timeout_seconds(),
            voice_coach_enabled: false,
            voice_tts_enabled: true,
            voice_rate: default_voice_rate(),
            voice_volume: default_voice_volume(),
            live_poll_interval_ms: default_poll_interval_ms(),
            cue_objectives_enabled: true,
            cue_cs_pace_enabled: true,
            cue_death_review_enabled: true,
            cue_death_use_llm: false,
        }
    }
}

pub fn mask_secret(secret: &str) -> String {
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "••••••••".to_owned();
    }
    let prefix: String = chars[..4].iter().collect();
    let suffix: String = chars[chars.len() - 4..].iter().collect();
    format!("{prefix}••••{suffix}")
}

fn sanitize_preset(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "deepseek" => "deepseek",
        "openai" => "openai",
        "qwen" => "qwen",
        "zhipu" => "zhipu",
        "ollama" => "ollama",
        "custom" => "custom",
        _ => "deepseek",
    }
    .to_owned()
}

fn sanitize_persona(raw: &str) -> String {
    match raw.trim().to_ascii_lowercase().as_str() {
        "strict" => "strict",
        "encouraging" => "encouraging",
        _ => "analyst",
    }
    .to_owned()
}

pub fn sanitize_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("模型接口地址不能为空".to_owned());
    }
    if trimmed.len() > MAX_BASE_URL_LEN {
        return Err("模型接口地址过长".to_owned());
    }
    let lower = trimmed.to_ascii_lowercase();
    if !lower.starts_with("https://") && !lower.starts_with("http://") {
        return Err("模型接口地址必须以 http:// 或 https:// 开头".to_owned());
    }
    Ok(trimmed.to_owned())
}

impl AiCoachConfig {
    pub fn normalized(mut self) -> Self {
        self.provider_preset = sanitize_preset(&self.provider_preset);
        self.base_url = sanitize_base_url(&self.base_url).unwrap_or_else(|_| default_base_url());
        let trimmed_model: String = self.model.trim().chars().take(MAX_MODEL_LEN).collect();
        self.model = if trimmed_model.is_empty() {
            default_model()
        } else {
            trimmed_model
        };
        self.api_key = self.api_key.trim().chars().take(MAX_API_KEY_LEN).collect();
        self.persona = sanitize_persona(&self.persona);
        self.timeout_seconds = self.timeout_seconds.clamp(5, 60);
        self.voice_rate = if self.voice_rate.is_finite() {
            self.voice_rate.clamp(0.7, 1.5)
        } else {
            default_voice_rate()
        };
        self.voice_volume = if self.voice_volume.is_finite() {
            self.voice_volume.clamp(0.0, 1.0)
        } else {
            default_voice_volume()
        };
        self.live_poll_interval_ms = self.live_poll_interval_ms.clamp(1_500, 10_000);
        self
    }

    pub fn apply_patch(&self, patch: AiCoachConfigPatch) -> Result<Self, String> {
        let mut next = self.clone();
        if let Some(preset) = patch.provider_preset {
            next.provider_preset = sanitize_preset(&preset);
        }
        if let Some(base_url) = patch.base_url {
            next.base_url = sanitize_base_url(&base_url)?;
        }
        if let Some(model) = patch.model {
            let trimmed: String = model.trim().chars().take(MAX_MODEL_LEN).collect();
            if trimmed.is_empty() {
                return Err("模型名称不能为空".to_owned());
            }
            next.model = trimmed;
        }
        if patch.clear_api_key == Some(true) {
            next.api_key.clear();
        } else if let Some(key) = patch.api_key {
            let trimmed: String = key.trim().chars().take(MAX_API_KEY_LEN).collect();
            if !trimmed.is_empty() {
                next.api_key = trimmed;
            }
        }
        if let Some(persona) = patch.persona {
            next.persona = sanitize_persona(&persona);
        }
        if let Some(timeout) = patch.timeout_seconds {
            next.timeout_seconds = timeout.clamp(5, 60);
        }
        if let Some(enabled) = patch.voice_coach_enabled {
            next.voice_coach_enabled = enabled;
        }
        if let Some(tts) = patch.voice_tts_enabled {
            next.voice_tts_enabled = tts;
        }
        if let Some(rate) = patch.voice_rate {
            if rate.is_finite() {
                next.voice_rate = rate.clamp(0.7, 1.5);
            }
        }
        if let Some(vol) = patch.voice_volume {
            if vol.is_finite() {
                next.voice_volume = vol.clamp(0.0, 1.0);
            }
        }
        if let Some(poll) = patch.live_poll_interval_ms {
            next.live_poll_interval_ms = poll.clamp(1_500, 10_000);
        }
        if let Some(v) = patch.cue_objectives_enabled {
            next.cue_objectives_enabled = v;
        }
        if let Some(v) = patch.cue_cs_pace_enabled {
            next.cue_cs_pace_enabled = v;
        }
        if let Some(v) = patch.cue_death_review_enabled {
            next.cue_death_review_enabled = v;
        }
        if let Some(v) = patch.cue_death_use_llm {
            next.cue_death_use_llm = v;
        }
        Ok(next.normalized())
    }

    pub fn to_public(&self) -> AiCoachPublicConfig {
        AiCoachPublicConfig {
            provider_preset: self.provider_preset.clone(),
            base_url: self.base_url.clone(),
            model: self.model.clone(),
            has_api_key: !self.api_key.trim().is_empty(),
            api_key_masked: mask_secret(&self.api_key),
            persona: self.persona.clone(),
            timeout_seconds: self.timeout_seconds,
            voice_coach_enabled: self.voice_coach_enabled,
            voice_tts_enabled: self.voice_tts_enabled,
            voice_rate: self.voice_rate,
            voice_volume: self.voice_volume,
            live_poll_interval_ms: self.live_poll_interval_ms,
            cue_objectives_enabled: self.cue_objectives_enabled,
            cue_cs_pace_enabled: self.cue_cs_pace_enabled,
            cue_death_review_enabled: self.cue_death_review_enabled,
            cue_death_use_llm: self.cue_death_use_llm,
        }
    }

    pub fn can_call_llm(&self) -> bool {
        if self.provider_preset == "ollama" {
            return !self.base_url.is_empty() && !self.model.is_empty();
        }
        !self.api_key.trim().is_empty() && !self.base_url.is_empty() && !self.model.is_empty()
    }
}

pub fn config_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("ai-coach-config.json")
}

pub fn load_config(path: &Path) -> AiCoachConfig {
    let Ok(raw) = fs::read_to_string(path) else {
        return AiCoachConfig::default();
    };
    serde_json::from_str::<AiCoachConfig>(&raw)
        .map(AiCoachConfig::normalized)
        .unwrap_or_default()
}

pub fn save_config(path: &Path, config: &AiCoachConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("创建 AI 教练配置目录失败: {error}"))?;
    }
    let payload = serde_json::to_string_pretty(config)
        .map_err(|error| format!("序列化 AI 教练配置失败: {error}"))?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, payload).map_err(|error| format!("写入 AI 教练配置失败: {error}"))?;
    fs::rename(&temp, path).map_err(|error| format!("保存 AI 教练配置失败: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_api_key_and_preserves_existing_key_on_blank_patch() {
        let base = AiCoachConfig::default()
            .apply_patch(AiCoachConfigPatch {
                api_key: Some("sk-test-1234567890abcd".into()),
                ..Default::default()
            })
            .unwrap();
        assert!(base.to_public().has_api_key);
        assert_eq!(base.to_public().api_key_masked, "sk-t••••abcd");

        let updated = base
            .apply_patch(AiCoachConfigPatch {
                model: Some("deepseek-reasoner".into()),
                api_key: Some("   ".into()),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(updated.api_key, "sk-test-1234567890abcd");
        assert_eq!(updated.model, "deepseek-reasoner");

        let cleared = updated
            .apply_patch(AiCoachConfigPatch {
                clear_api_key: Some(true),
                ..Default::default()
            })
            .unwrap();
        assert!(!cleared.to_public().has_api_key);
    }

    #[test]
    fn rejects_non_http_base_url() {
        let err = AiCoachConfig::default()
            .apply_patch(AiCoachConfigPatch {
                base_url: Some("file:///etc/passwd".into()),
                ..Default::default()
            })
            .unwrap_err();
        assert!(err.contains("http://"));
    }
}
