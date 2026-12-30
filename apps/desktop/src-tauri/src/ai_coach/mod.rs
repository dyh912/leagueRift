pub mod config;
pub mod live_coach;
pub mod llm_client;
pub mod review_digest;

use config::{
    AiCoachConfig, AiCoachConfigPatch, AiCoachPublicConfig, config_path, load_config, save_config,
};
use live_coach::{
    CoachVoiceCue, LiveCoachEngine, LiveGameTelemetry, fetch_live_game_telemetry, make_cue,
};
use llm_client::{
    AiReviewReport, LlmTestResult, generate_ai_match_review, generate_live_death_tip,
    test_llm_connection,
};
use review_digest::{MatchReviewDigest, extract_match_review_digest};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};

const MAX_RECENT_CUES: usize = 30;
const MAX_REVIEW_CACHE: usize = 32;

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveCoachStatus {
    pub polling: bool,
    pub gameflow_phase: String,
    pub live_connected: bool,
    pub last_game_time_label: Option<String>,
    pub last_error: Option<String>,
    pub recent_cues: Vec<CoachVoiceCue>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiCoachSnapshot {
    pub config: AiCoachPublicConfig,
    pub live_status: LiveCoachStatus,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeMatchRequest {
    pub game_id: String,
    pub game: Value,
    pub timeline: Option<Value>,
    pub focus_puuid: Option<String>,
    pub champion_names: Option<HashMap<i64, String>>,
    #[serde(default)]
    pub use_llm: bool,
    #[serde(default)]
    pub force_refresh: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeMatchResponse {
    pub digest: MatchReviewDigest,
    pub llm_report: Option<AiReviewReport>,
    pub llm_error: Option<String>,
    pub from_cache: bool,
}

struct AiCoachRuntime {
    config_file: PathBuf,
    config: AiCoachConfig,
    live_status: LiveCoachStatus,
    review_cache: HashMap<String, AiReviewReport>,
}

pub struct AiCoachState {
    runtime: Arc<Mutex<AiCoachRuntime>>,
    poll_generation: Arc<AtomicU64>,
}

impl AiCoachState {
    pub fn open(app_data_dir: &std::path::Path) -> Self {
        let path = config_path(app_data_dir);
        let config = load_config(&path);
        Self {
            runtime: Arc::new(Mutex::new(AiCoachRuntime {
                config_file: path,
                config,
                live_status: LiveCoachStatus::default(),
                review_cache: HashMap::new(),
            })),
            poll_generation: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn snapshot(&self) -> AiCoachSnapshot {
        self.runtime
            .lock()
            .map(|rt| AiCoachSnapshot {
                config: rt.config.to_public(),
                live_status: rt.live_status.clone(),
            })
            .unwrap_or_else(|_| AiCoachSnapshot {
                config: AiCoachConfig::default().to_public(),
                live_status: LiveCoachStatus::default(),
            })
    }

    pub fn stop(&self) {
        self.poll_generation.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut rt) = self.runtime.lock() {
            rt.live_status.polling = false;
            rt.live_status.live_connected = false;
        }
    }

    fn emit_snapshot(&self, app: &AppHandle) {
        let _ = app.emit("ai-coach://state", self.snapshot());
    }

    fn record_and_emit_cue(&self, app: &AppHandle, cue: CoachVoiceCue) {
        if let Ok(mut rt) = self.runtime.lock() {
            rt.live_status.recent_cues.insert(0, cue.clone());
            rt.live_status.recent_cues.truncate(MAX_RECENT_CUES);
        }
        let _ = app.emit("ai-coach://cue", cue);
        self.emit_snapshot(app);
    }

    fn sync_polling_loop(&self, app: &AppHandle) {
        let (should_poll, interval_ms) = match self.runtime.lock() {
            Ok(mut rt) => {
                let active =
                    rt.config.voice_coach_enabled && rt.live_status.gameflow_phase == "InProgress";
                rt.live_status.polling = active;
                if !active {
                    rt.live_status.live_connected = false;
                }
                (active, rt.config.live_poll_interval_ms)
            }
            Err(_) => (false, 2_000),
        };

        let generation = self.poll_generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.emit_snapshot(app);
        if !should_poll {
            return;
        }

        let app_handle = app.clone();
        let runtime = Arc::clone(&self.runtime);
        let gen_ref = Arc::clone(&self.poll_generation);

        tauri::async_runtime::spawn(async move {
            let mut engine = LiveCoachEngine::default();
            loop {
                if gen_ref.load(Ordering::SeqCst) != generation {
                    break;
                }
                let config_snapshot = match runtime.lock() {
                    Ok(rt) => rt.config.clone(),
                    Err(_) => break,
                };
                if !config_snapshot.voice_coach_enabled {
                    break;
                }

                match fetch_live_game_telemetry().await {
                    Ok(telemetry) => {
                        let eval = engine.evaluate(&telemetry, &config_snapshot);
                        if let Ok(mut rt) = runtime.lock() {
                            rt.live_status.live_connected = true;
                            rt.live_status.last_game_time_label =
                                Some(telemetry.game_time_label.clone());
                            rt.live_status.last_error = None;
                        }
                        if let Some(state) = app_handle.try_state::<AiCoachState>() {
                            for cue in eval.cues {
                                state.record_and_emit_cue(&app_handle, cue);
                            }
                            if eval.should_request_death_llm {
                                let tip_cfg = config_snapshot.clone();
                                let tip_app = app_handle.clone();
                                let champ = telemetry.active_champion_name.clone();
                                let t_label = telemetry.game_time_label.clone();
                                let sec = telemetry.game_time_seconds as i64;
                                let (k, d, a, cs, gold) = (
                                    telemetry.kills,
                                    telemetry.deaths,
                                    telemetry.assists,
                                    telemetry.creep_score,
                                    telemetry.current_gold,
                                );
                                tauri::async_runtime::spawn(async move {
                                    let text = match generate_live_death_tip(
                                        &tip_cfg, &champ, &t_label, k, d, a, cs, gold,
                                    )
                                    .await
                                    {
                                        Ok(tip) => tip,
                                        Err(_) => {
                                            "稳住心态，复活补好状态和真眼再看视野推进。".to_owned()
                                        }
                                    };
                                    if let Some(st) = tip_app.try_state::<AiCoachState>() {
                                        st.record_and_emit_cue(
                                            &tip_app,
                                            make_cue("death-review", "normal", sec, &text, "llm"),
                                        );
                                    }
                                });
                            }
                        }
                    }
                    Err(err) => {
                        if let Ok(mut rt) = runtime.lock() {
                            rt.live_status.live_connected = false;
                            rt.live_status.last_error = Some(err);
                        }
                    }
                }

                tokio::time::sleep(Duration::from_millis(interval_ms)).await;
            }
        });
    }
}

pub fn dispatch_gameflow_phase(app: &AppHandle, phase: &str) {
    let Some(state) = app.try_state::<AiCoachState>() else {
        return;
    };
    let changed = {
        let Ok(mut rt) = state.runtime.lock() else {
            return;
        };
        if rt.live_status.gameflow_phase == phase {
            false
        } else {
            rt.live_status.gameflow_phase = phase.to_owned();
            if phase != "InProgress" {
                rt.live_status.live_connected = false;
                rt.live_status.last_game_time_label = None;
            }
            true
        }
    };
    if changed {
        state.sync_polling_loop(app);
    }
}

#[tauri::command]
pub fn ai_coach_get_state(state: tauri::State<'_, AiCoachState>) -> AiCoachSnapshot {
    state.snapshot()
}

#[tauri::command]
pub fn ai_coach_update_config(
    app: AppHandle,
    state: tauri::State<'_, AiCoachState>,
    patch: AiCoachConfigPatch,
) -> Result<AiCoachSnapshot, String> {
    {
        let mut rt = state
            .runtime
            .lock()
            .map_err(|_| "AI 教练状态锁不可用".to_owned())?;
        let next = rt.config.apply_patch(patch)?;
        save_config(&rt.config_file, &next)?;
        rt.config = next;
    }
    state.sync_polling_loop(&app);
    Ok(state.snapshot())
}

#[tauri::command]
pub async fn ai_coach_test_llm(
    state: tauri::State<'_, AiCoachState>,
) -> Result<LlmTestResult, String> {
    let cfg = state
        .runtime
        .lock()
        .map(|rt| rt.config.clone())
        .map_err(|_| "AI 教练状态锁不可用".to_owned())?;
    test_llm_connection(&cfg).await
}

#[tauri::command]
pub async fn ai_coach_analyze_match(
    state: tauri::State<'_, AiCoachState>,
    request: AnalyzeMatchRequest,
) -> Result<AnalyzeMatchResponse, String> {
    let digest = extract_match_review_digest(
        &request.game_id,
        &request.game,
        request.timeline.as_ref(),
        request.focus_puuid.as_deref(),
        request.champion_names.as_ref(),
    )?;

    if !request.use_llm {
        return Ok(AnalyzeMatchResponse {
            digest,
            llm_report: None,
            llm_error: None,
            from_cache: false,
        });
    }

    let (cfg, cache_key, cached) = {
        let rt = state
            .runtime
            .lock()
            .map_err(|_| "AI 教练状态锁不可用".to_owned())?;
        let key = format!(
            "{}:{}:{}:{}:{}",
            digest.game_id,
            digest.focus_player.puuid,
            rt.config.model,
            rt.config.persona,
            digest.timeline_available
        );
        let cached = if request.force_refresh {
            None
        } else {
            rt.review_cache.get(&key).cloned()
        };
        (rt.config.clone(), key, cached)
    };

    if let Some(report) = cached {
        return Ok(AnalyzeMatchResponse {
            digest,
            llm_report: Some(report),
            llm_error: None,
            from_cache: true,
        });
    }

    match generate_ai_match_review(&cfg, &digest).await {
        Ok(report) => {
            if let Ok(mut rt) = state.runtime.lock() {
                if rt.review_cache.len() >= MAX_REVIEW_CACHE {
                    if let Some(oldest) = rt.review_cache.keys().next().cloned() {
                        rt.review_cache.remove(&oldest);
                    }
                }
                rt.review_cache.insert(cache_key, report.clone());
            }
            Ok(AnalyzeMatchResponse {
                digest,
                llm_report: Some(report),
                llm_error: None,
                from_cache: false,
            })
        }
        Err(err) => Ok(AnalyzeMatchResponse {
            digest,
            llm_report: None,
            llm_error: Some(err),
            from_cache: false,
        }),
    }
}

#[tauri::command]
pub async fn ai_coach_get_live_telemetry() -> Result<LiveGameTelemetry, String> {
    fetch_live_game_telemetry().await
}

#[tauri::command]
pub fn ai_coach_emit_demo_cue(
    app: AppHandle,
    state: tauri::State<'_, AiCoachState>,
    scenario: Option<String>,
) -> CoachVoiceCue {
    let cue = match scenario.as_deref().unwrap_or("objective") {
        "cs" => make_cue(
            "cs-pace",
            "normal",
            600,
            "10 分钟补刀 74，每分钟 7.4 刀，发育节奏非常稳，回城补出核心小件即可接小龙团。",
            "rule",
        ),
        "death" => make_cue(
            "death-review",
            "normal",
            815,
            "稳住心态，身上已有 1450 金币，复活立刻补出装备并带一颗真眼控河道入口。",
            "rule",
        ),
        _ => make_cue(
            "objective",
            "high",
            255,
            "距离第一条小龙刷新还有 45 秒，先推完当前兵线回城补状态，提前落位抢占河道视野。",
            "rule",
        ),
    };
    state.record_and_emit_cue(&app, cue.clone());
    cue
}

#[tauri::command]
pub fn ai_coach_clear_cues(
    app: AppHandle,
    state: tauri::State<'_, AiCoachState>,
) -> AiCoachSnapshot {
    if let Ok(mut rt) = state.runtime.lock() {
        rt.live_status.recent_cues.clear();
    }
    state.emit_snapshot(&app);
    state.snapshot()
}
