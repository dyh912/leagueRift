pub mod config;
pub mod engine;

use crate::bridge;
use config::{AutomationConfig, config_path, load_config, save_config};
use engine::{
    AutomationLogEntry, AutomationStatus, ChampSelectTracker, PendingAutomationAction,
    PlannedChampSelectAction, decide_champ_select_action,
};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};

const MAX_RECENT_LOGS: usize = 20;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationSnapshot {
    pub config: AutomationConfig,
    pub status: AutomationStatus,
}

struct AutomationRuntime {
    config_file: PathBuf,
    config: AutomationConfig,
    status: AutomationStatus,
    tracker: ChampSelectTracker,
}

pub struct AutomationState {
    runtime: Arc<Mutex<AutomationRuntime>>,
    accept_generation: Arc<AtomicU64>,
    play_again_generation: Arc<AtomicU64>,
    champ_select_generation: Arc<AtomicU64>,
}

impl AutomationState {
    pub fn open(app_data_dir: &std::path::Path) -> Self {
        let path = config_path(app_data_dir);
        let config = load_config(&path);
        Self {
            runtime: Arc::new(Mutex::new(AutomationRuntime {
                config_file: path,
                config,
                status: AutomationStatus::default(),
                tracker: ChampSelectTracker::default(),
            })),
            accept_generation: Arc::new(AtomicU64::new(0)),
            play_again_generation: Arc::new(AtomicU64::new(0)),
            champ_select_generation: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn snapshot(&self) -> AutomationSnapshot {
        self.runtime
            .lock()
            .map(|rt| AutomationSnapshot {
                config: rt.config.clone(),
                status: rt.status.clone(),
            })
            .unwrap_or_else(|_| AutomationSnapshot {
                config: AutomationConfig::default(),
                status: AutomationStatus::default(),
            })
    }

    fn cancel_all_pending(&self) {
        self.accept_generation.fetch_add(1, Ordering::SeqCst);
        self.play_again_generation.fetch_add(1, Ordering::SeqCst);
        self.champ_select_generation.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut rt) = self.runtime.lock() {
            rt.status.pending_action = None;
        }
    }

    fn push_log(rt: &mut AutomationRuntime, level: &str, message: impl Into<String>) {
        let message = message.into();
        if level == "error" {
            rt.status.last_error = Some(message.clone());
        } else if level == "action" {
            rt.status.last_action = Some(message.clone());
            rt.status.last_error = None;
        }
        rt.status.recent_logs.insert(
            0,
            AutomationLogEntry {
                timestamp: now_millis(),
                level: level.to_owned(),
                message,
            },
        );
        rt.status.recent_logs.truncate(MAX_RECENT_LOGS);
    }

    fn emit_snapshot(&self, app: &AppHandle) {
        let _ = app.emit("automation://state", self.snapshot());
    }
}

fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

pub fn dispatch_lcu_event(app: &AppHandle, uri: &str, data: &Value) {
    let Some(state) = app.try_state::<AutomationState>() else {
        return;
    };

    match uri {
        "/lol-gameflow/v1/gameflow-phase" => {
            let phase = data.as_str().unwrap_or("").to_owned();
            handle_gameflow_phase(app, &state, &phase);
        }
        "/lol-matchmaking/v1/ready-check" => {
            let response = data
                .get("playerResponse")
                .and_then(Value::as_str)
                .unwrap_or("");
            if matches!(response, "Accepted" | "Declined") {
                state.accept_generation.fetch_add(1, Ordering::SeqCst);
                if let Ok(mut rt) = state.runtime.lock() {
                    if rt
                        .status
                        .pending_action
                        .as_ref()
                        .is_some_and(|pending| pending.kind == "auto-accept")
                    {
                        rt.status.pending_action = None;
                    }
                }
                state.emit_snapshot(app);
            }
        }
        "/lol-gameflow/v1/session" => {
            let is_custom = data
                .get("gameData")
                .and_then(|game| game.get("isCustomGame"))
                .and_then(Value::as_bool)
                .unwrap_or(false);
            if let Ok(mut rt) = state.runtime.lock() {
                rt.status.is_custom_game = is_custom;
            }
        }
        "/lol-champ-select/v1/session" => {
            handle_champ_select_session(app, &state, data);
        }
        _ => {}
    }
}

fn handle_gameflow_phase(app: &AppHandle, state: &AutomationState, phase: &str) {
    let (config, paused) = {
        let Ok(mut rt) = state.runtime.lock() else {
            return;
        };
        let previous = rt.status.current_phase.clone();
        rt.status.current_phase = phase.to_owned();

        if previous != phase {
            if phase != "ReadyCheck" {
                state.accept_generation.fetch_add(1, Ordering::SeqCst);
            }
            if phase != "ChampSelect" {
                state.champ_select_generation.fetch_add(1, Ordering::SeqCst);
                rt.tracker.reset();
            }
            if !matches!(phase, "EndOfGame" | "PreEndOfGame") {
                state.play_again_generation.fetch_add(1, Ordering::SeqCst);
            }
            rt.status.pending_action = None;
        }
        (rt.config.clone(), rt.status.temporarily_disabled)
    };

    if paused {
        state.emit_snapshot(app);
        return;
    }

    if phase == "ReadyCheck" && config.auto_accept_enabled {
        let delay_ms = u64::from(config.auto_accept_delay_seconds) * 1_000;
        let generation = state.accept_generation.fetch_add(1, Ordering::SeqCst) + 1;
        if let Ok(mut rt) = state.runtime.lock() {
            rt.status.pending_action = Some(PendingAutomationAction {
                kind: "auto-accept".into(),
                label: format!("将在 {} 秒后自动接受对局", config.auto_accept_delay_seconds),
                execute_at: now_millis() + delay_ms as i64,
                champion_id: None,
            });
        }
        let app_handle = app.clone();
        let runtime = Arc::clone(&state.runtime);
        let gen_ref = Arc::clone(&state.accept_generation);
        tauri::async_runtime::spawn(async move {
            if delay_ms > 0 {
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            }
            if gen_ref.load(Ordering::SeqCst) != generation {
                return;
            }
            let result =
                bridge::automation_lcu_post_empty("/lol-matchmaking/v1/ready-check/accept").await;
            if let Ok(mut rt) = runtime.lock() {
                if rt
                    .status
                    .pending_action
                    .as_ref()
                    .is_some_and(|pending| pending.kind == "auto-accept")
                {
                    rt.status.pending_action = None;
                }
                match result {
                    Ok(()) => AutomationState::push_log(&mut rt, "action", "已自动接受对局"),
                    Err(error) => AutomationState::push_log(
                        &mut rt,
                        "error",
                        format!("自动接受对局失败: {error}"),
                    ),
                }
            }
            if let Some(st) = app_handle.try_state::<AutomationState>() {
                st.emit_snapshot(&app_handle);
            }
        });
    } else if matches!(phase, "EndOfGame" | "PreEndOfGame") && config.auto_play_again_enabled {
        let delay_ms = 2_000_u64;
        let generation = state.play_again_generation.fetch_add(1, Ordering::SeqCst) + 1;
        if let Ok(mut rt) = state.runtime.lock() {
            rt.status.pending_action = Some(PendingAutomationAction {
                kind: "auto-play-again".into(),
                label: "将在 2 秒后自动回到房间".into(),
                execute_at: now_millis() + delay_ms as i64,
                champion_id: None,
            });
        }
        let app_handle = app.clone();
        let runtime = Arc::clone(&state.runtime);
        let gen_ref = Arc::clone(&state.play_again_generation);
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
            if gen_ref.load(Ordering::SeqCst) != generation {
                return;
            }
            let result = bridge::automation_lcu_post_empty("/lol-lobby/v2/play-again").await;
            if let Ok(mut rt) = runtime.lock() {
                if rt
                    .status
                    .pending_action
                    .as_ref()
                    .is_some_and(|pending| pending.kind == "auto-play-again")
                {
                    rt.status.pending_action = None;
                }
                match result {
                    Ok(()) => AutomationState::push_log(&mut rt, "action", "已自动回到房间"),
                    Err(error) => AutomationState::push_log(
                        &mut rt,
                        "error",
                        format!("自动回到房间失败: {error}"),
                    ),
                }
            }
            if let Some(st) = app_handle.try_state::<AutomationState>() {
                st.emit_snapshot(&app_handle);
            }
        });
    }

    state.emit_snapshot(app);
}

fn handle_champ_select_session(app: &AppHandle, state: &AutomationState, session: &Value) {
    let planned = {
        let Ok(mut rt) = state.runtime.lock() else {
            return;
        };
        let config = rt.config.clone();
        let is_custom = rt.status.is_custom_game;
        let disabled = rt.status.temporarily_disabled;
        decide_champ_select_action(
            &config,
            session,
            is_custom,
            disabled,
            &mut rt.tracker,
            now_millis(),
        )
    };

    let Some(action) = planned else {
        return;
    };

    let generation = state.champ_select_generation.fetch_add(1, Ordering::SeqCst) + 1;
    let (delay_ms, pending_kind, label, champion_id) = match &action {
        PlannedChampSelectAction::Pick {
            champion_id,
            complete,
            delay_ms,
            ..
        } => (
            *delay_ms,
            "auto-pick",
            format!(
                "将在 {} 秒后自动{}英雄 #{}",
                delay_ms / 1000,
                if *complete { "锁定" } else { "预选" },
                champion_id
            ),
            Some(*champion_id),
        ),
        PlannedChampSelectAction::Ban {
            champion_id,
            complete,
            delay_ms,
            ..
        } => (
            *delay_ms,
            "auto-ban",
            format!(
                "将在 {} 秒后自动{}禁用英雄 #{}",
                delay_ms / 1000,
                if *complete { "锁定" } else { "亮起" },
                champion_id
            ),
            Some(*champion_id),
        ),
        PlannedChampSelectAction::BenchSwap {
            champion_id,
            delay_ms,
        } => (
            *delay_ms,
            "aram-bench-swap",
            format!(
                "将在 {} 秒后从备战席抢换英雄 #{}",
                delay_ms.div_ceil(1000),
                champion_id
            ),
            Some(*champion_id),
        ),
    };

    if let Ok(mut rt) = state.runtime.lock() {
        rt.status.pending_action = Some(PendingAutomationAction {
            kind: pending_kind.into(),
            label,
            execute_at: now_millis() + delay_ms as i64,
            champion_id,
        });
    }
    state.emit_snapshot(app);

    let app_handle = app.clone();
    let runtime = Arc::clone(&state.runtime);
    let gen_ref = Arc::clone(&state.champ_select_generation);
    tauri::async_runtime::spawn(async move {
        if delay_ms > 0 {
            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        }
        if gen_ref.load(Ordering::SeqCst) != generation {
            return;
        }

        let (result, action_label, record_action) = match action {
            PlannedChampSelectAction::Pick {
                action_id,
                champion_id,
                complete,
                ..
            } => {
                let path = format!("/lol-champ-select/v1/session/actions/{action_id}");
                let body = json!({
                    "type": "pick",
                    "championId": champion_id,
                    "completed": complete,
                });
                let res = bridge::automation_lcu_patch_json(&path, &body).await;
                (
                    res,
                    format!(
                        "已自动{}英雄 #{}",
                        if complete { "锁定" } else { "预选" },
                        champion_id
                    ),
                    Some((action_id, champion_id)),
                )
            }
            PlannedChampSelectAction::Ban {
                action_id,
                champion_id,
                complete,
                ..
            } => {
                let path = format!("/lol-champ-select/v1/session/actions/{action_id}");
                let body = json!({
                    "type": "ban",
                    "championId": champion_id,
                    "completed": complete,
                });
                let res = bridge::automation_lcu_patch_json(&path, &body).await;
                (
                    res,
                    format!(
                        "已自动{}禁用英雄 #{}",
                        if complete { "锁定" } else { "亮起" },
                        champion_id
                    ),
                    Some((action_id, champion_id)),
                )
            }
            PlannedChampSelectAction::BenchSwap { champion_id, .. } => {
                let path = format!("/lol-champ-select/v1/session/bench/swap/{champion_id}");
                let res = bridge::automation_lcu_post_empty(&path).await;
                (
                    res,
                    format!("已从大乱斗备战席抢换英雄 #{}", champion_id),
                    None,
                )
            }
        };

        if let Ok(mut rt) = runtime.lock() {
            rt.status.pending_action = None;
            match result {
                Ok(()) => {
                    if let Some((action_id, champion_id)) = record_action {
                        rt.tracker
                            .acted_action_champions
                            .insert(action_id, champion_id);
                    }
                    AutomationState::push_log(&mut rt, "action", action_label);
                }
                Err(error) => {
                    AutomationState::push_log(&mut rt, "error", format!("自动化操作失败: {error}"));
                }
            }
        }
        if let Some(st) = app_handle.try_state::<AutomationState>() {
            st.emit_snapshot(&app_handle);
        }
    });
}

#[tauri::command]
pub fn automation_get_state(state: tauri::State<'_, AutomationState>) -> AutomationSnapshot {
    state.snapshot()
}

#[tauri::command]
pub fn automation_update_config(
    app: AppHandle,
    state: tauri::State<'_, AutomationState>,
    config: AutomationConfig,
) -> Result<AutomationSnapshot, String> {
    let normalized = config.normalized();
    state.cancel_all_pending();
    {
        let mut rt = state
            .runtime
            .lock()
            .map_err(|_| "自动化状态锁不可用".to_owned())?;
        save_config(&rt.config_file, &normalized)?;
        rt.config = normalized;
    }
    state.emit_snapshot(&app);
    Ok(state.snapshot())
}

#[tauri::command]
pub fn automation_set_paused(
    app: AppHandle,
    state: tauri::State<'_, AutomationState>,
    paused: bool,
) -> Result<AutomationSnapshot, String> {
    if paused {
        state.cancel_all_pending();
    }
    {
        let mut rt = state
            .runtime
            .lock()
            .map_err(|_| "自动化状态锁不可用".to_owned())?;
        rt.status.temporarily_disabled = paused;
        AutomationState::push_log(
            &mut rt,
            "info",
            if paused {
                "已临时暂停所有自动化操作"
            } else {
                "已恢复自动化监听"
            },
        );
    }
    state.emit_snapshot(&app);
    Ok(state.snapshot())
}

#[tauri::command]
pub fn automation_cancel_pending(
    app: AppHandle,
    state: tauri::State<'_, AutomationState>,
) -> AutomationSnapshot {
    state.cancel_all_pending();
    if let Ok(mut rt) = state.runtime.lock() {
        AutomationState::push_log(&mut rt, "info", "已手动取消待执行的自动化倒计时");
    }
    state.emit_snapshot(&app);
    state.snapshot()
}
