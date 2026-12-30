use super::config::AutomationConfig;
use serde::Serialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationLogEntry {
    pub timestamp: i64,
    pub level: String,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingAutomationAction {
    pub kind: String,
    pub label: String,
    pub execute_at: i64,
    pub champion_id: Option<i64>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationStatus {
    pub temporarily_disabled: bool,
    pub current_phase: String,
    pub is_custom_game: bool,
    pub pending_action: Option<PendingAutomationAction>,
    pub last_action: Option<String>,
    pub last_error: Option<String>,
    pub recent_logs: Vec<AutomationLogEntry>,
}

#[derive(Clone, Debug, Default)]
pub struct ChampSelectTracker {
    pub acted_action_champions: HashMap<i64, i64>,
    pub user_takeover_actions: HashSet<i64>,
    pub bench_first_seen: HashMap<i64, i64>,
}

impl ChampSelectTracker {
    pub fn reset(&mut self) {
        self.acted_action_champions.clear();
        self.user_takeover_actions.clear();
        self.bench_first_seen.clear();
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PlannedChampSelectAction {
    Pick {
        action_id: i64,
        champion_id: i64,
        complete: bool,
        delay_ms: u64,
    },
    Ban {
        action_id: i64,
        champion_id: i64,
        complete: bool,
        delay_ms: u64,
    },
    BenchSwap {
        champion_id: i64,
        delay_ms: u64,
    },
}

fn collect_actions(session: &Value) -> Vec<&Value> {
    session
        .get("actions")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten()
        .collect()
}

fn positive_i64(value: Option<&Value>) -> Option<i64> {
    value.and_then(Value::as_i64).filter(|id| *id > 0)
}

fn collect_unavailable_champions(
    session: &Value,
    local_cell_id: i64,
    include_teammate_intents: bool,
) -> HashSet<i64> {
    let mut blocked = HashSet::new();

    if let Some(bans) = session.get("bans") {
        for key in ["myTeamBans", "theirTeamBans"] {
            if let Some(list) = bans.get(key).and_then(Value::as_array) {
                for item in list {
                    if let Some(id) = positive_i64(Some(item)) {
                        blocked.insert(id);
                    }
                }
            }
        }
    }

    for team_key in ["myTeam", "theirTeam"] {
        if let Some(team) = session.get(team_key).and_then(Value::as_array) {
            for member in team {
                let cell_id = member.get("cellId").and_then(Value::as_i64);
                if cell_id == Some(local_cell_id) {
                    continue;
                }
                if let Some(champ) = positive_i64(member.get("championId")) {
                    blocked.insert(champ);
                }
                if team_key == "myTeam" && include_teammate_intents {
                    if let Some(intent) = positive_i64(member.get("championPickIntent")) {
                        blocked.insert(intent);
                    }
                }
            }
        }
    }

    for action in collect_actions(session) {
        let actor = action.get("actorCellId").and_then(Value::as_i64);
        if actor == Some(local_cell_id) {
            continue;
        }
        let completed = action
            .get("completed")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let action_type = action.get("type").and_then(Value::as_str).unwrap_or("");
        if completed && matches!(action_type, "pick" | "ban") {
            if let Some(champ) = positive_i64(action.get("championId")) {
                blocked.insert(champ);
            }
        }
    }

    blocked
}

pub fn decide_champ_select_action(
    config: &AutomationConfig,
    session: &Value,
    is_custom_game: bool,
    temporarily_disabled: bool,
    tracker: &mut ChampSelectTracker,
    now_ms: i64,
) -> Option<PlannedChampSelectAction> {
    if temporarily_disabled || (config.skip_custom_games && is_custom_game) {
        return None;
    }

    let local_cell_id = session.get("localPlayerCellId").and_then(Value::as_i64)?;
    if local_cell_id < 0 {
        return None;
    }

    // 1. 极地大乱斗（ARAM）备战席自动抢换（当该模式启用备战席时）。
    if config.aram_bench_swap_enabled
        && !config.aram_bench_champions.is_empty()
        && session
            .get("benchEnabled")
            .and_then(Value::as_bool)
            .unwrap_or(false)
    {
        let bench_ids: Vec<i64> = session
            .get("benchChampions")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter_map(|entry| {
                positive_i64(entry.get("championId")).or_else(|| positive_i64(Some(entry)))
            })
            .collect();

        let bench_set: HashSet<i64> = bench_ids.iter().copied().collect();
        tracker
            .bench_first_seen
            .retain(|champion_id, _| bench_set.contains(champion_id));
        for &champion_id in &bench_ids {
            tracker
                .bench_first_seen
                .entry(champion_id)
                .or_insert(now_ms);
        }

        let current_champion = session
            .get("myTeam")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .find(|member| member.get("cellId").and_then(Value::as_i64) == Some(local_cell_id))
            .and_then(|member| positive_i64(member.get("championId")));

        let current_priority = current_champion
            .and_then(|id| config.aram_bench_champions.iter().position(|&c| c == id));

        if let Some((target_index, &target_id)) = config
            .aram_bench_champions
            .iter()
            .enumerate()
            .find(|(_, id)| bench_set.contains(id))
        {
            let should_upgrade = current_priority.map_or(true, |cur| target_index < cur);
            if should_upgrade {
                let first_seen = tracker
                    .bench_first_seen
                    .get(&target_id)
                    .copied()
                    .unwrap_or(now_ms);
                let required_ms = i64::from(config.aram_bench_grab_delay_seconds) * 1_000;
                let elapsed_ms = (now_ms - first_seen).max(0);
                let remaining_ms = (required_ms - elapsed_ms).max(0) as u64;
                return Some(PlannedChampSelectAction::BenchSwap {
                    champion_id: target_id,
                    delay_ms: remaining_ms,
                });
            }
        }
    }

    // 2. 当前归属本地玩家的进行中选人/禁用动作。
    let active_action = collect_actions(session).into_iter().find(|action| {
        action.get("actorCellId").and_then(Value::as_i64) == Some(local_cell_id)
            && action.get("isInProgress").and_then(Value::as_bool) == Some(true)
            && action.get("completed").and_then(Value::as_bool) == Some(false)
    })?;

    let action_id = active_action.get("id").and_then(Value::as_i64)?;
    let action_type = active_action.get("type").and_then(Value::as_str)?;
    let current_action_champ = positive_i64(active_action.get("championId"));

    // 检测用户手动接管：若用户预选了与自动化所选不同的英雄，
    // 则将当前动作的控制权交还给用户。
    if let Some(current_champ) = current_action_champ {
        match tracker.acted_action_champions.get(&action_id) {
            Some(&auto_champ) if auto_champ != current_champ => {
                tracker.user_takeover_actions.insert(action_id);
                return None;
            }
            None => {
                tracker.user_takeover_actions.insert(action_id);
                return None;
            }
            _ => {}
        }
    }

    if tracker.user_takeover_actions.contains(&action_id) {
        return None;
    }

    match action_type {
        "pick" if config.auto_pick_enabled && !config.auto_pick_champions.is_empty() => {
            let blocked = collect_unavailable_champions(session, local_cell_id, false);
            let target = config
                .auto_pick_champions
                .iter()
                .copied()
                .find(|id| !blocked.contains(id))?;
            if current_action_champ == Some(target) && !config.auto_pick_lock_immediately {
                return None;
            }
            Some(PlannedChampSelectAction::Pick {
                action_id,
                champion_id: target,
                complete: config.auto_pick_lock_immediately,
                delay_ms: u64::from(config.auto_pick_delay_seconds) * 1_000,
            })
        }
        "ban" if config.auto_ban_enabled && !config.auto_ban_champions.is_empty() => {
            let blocked = collect_unavailable_champions(
                session,
                local_cell_id,
                config.auto_ban_avoid_teammate_intent,
            );
            let target = config
                .auto_ban_champions
                .iter()
                .copied()
                .find(|id| !blocked.contains(id))?;
            if current_action_champ == Some(target) && !config.auto_ban_lock_immediately {
                return None;
            }
            Some(PlannedChampSelectAction::Ban {
                action_id,
                champion_id: target,
                complete: config.auto_ban_lock_immediately,
                delay_ms: u64::from(config.auto_ban_delay_seconds) * 1_000,
            })
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn picks_first_available_champion_and_respects_user_takeover() {
        let mut config = AutomationConfig::default();
        config.auto_pick_enabled = true;
        config.auto_pick_champions = vec![157, 238, 103];
        config.auto_pick_delay_seconds = 2;
        config.auto_pick_lock_immediately = true;

        let session = json!({
            "localPlayerCellId": 1,
            "bans": { "myTeamBans": [157], "theirTeamBans": [] },
            "myTeam": [{ "cellId": 1, "championId": 0 }],
            "theirTeam": [],
            "actions": [[{
                "id": 10,
                "actorCellId": 1,
                "type": "pick",
                "championId": 0,
                "isInProgress": true,
                "completed": false
            }]]
        });

        let mut tracker = ChampSelectTracker::default();
        let planned =
            decide_champ_select_action(&config, &session, false, false, &mut tracker, 1000);
        assert_eq!(
            planned,
            Some(PlannedChampSelectAction::Pick {
                action_id: 10,
                champion_id: 238,
                complete: true,
                delay_ms: 2000,
            })
        );

        // 用户手动预选 81 号英雄 -> 自动化交还控制权。
        tracker.acted_action_champions.insert(10, 238);
        let takeover_session = json!({
            "localPlayerCellId": 1,
            "bans": { "myTeamBans": [157], "theirTeamBans": [] },
            "myTeam": [{ "cellId": 1, "championId": 81 }],
            "theirTeam": [],
            "actions": [[{
                "id": 10,
                "actorCellId": 1,
                "type": "pick",
                "championId": 81,
                "isInProgress": true,
                "completed": false
            }]]
        });
        let after_takeover = decide_champ_select_action(
            &config,
            &takeover_session,
            false,
            false,
            &mut tracker,
            2000,
        );
        assert_eq!(after_takeover, None);
        assert!(tracker.user_takeover_actions.contains(&10));
    }

    #[test]
    fn skips_teammate_intent_on_auto_ban_and_skips_custom_games() {
        let mut config = AutomationConfig::default();
        config.auto_ban_enabled = true;
        config.auto_ban_champions = vec![238, 157];
        config.auto_ban_avoid_teammate_intent = true;
        config.skip_custom_games = true;

        let session = json!({
            "localPlayerCellId": 0,
            "myTeam": [
                { "cellId": 0, "championId": 0 },
                { "cellId": 1, "championId": 0, "championPickIntent": 238 }
            ],
            "theirTeam": [],
            "actions": [[{
                "id": 5,
                "actorCellId": 0,
                "type": "ban",
                "championId": 0,
                "isInProgress": true,
                "completed": false
            }]]
        });

        let mut tracker = ChampSelectTracker::default();
        // 自定义对局默认跳过，以保护赛事 BP 同步流程。
        assert_eq!(
            decide_champ_select_action(&config, &session, true, false, &mut tracker, 1000),
            None
        );

        // 常规对局避开队友预选的 238 号英雄并选择 157 号英雄。
        let planned =
            decide_champ_select_action(&config, &session, false, false, &mut tracker, 1000);
        assert_eq!(
            planned,
            Some(PlannedChampSelectAction::Ban {
                action_id: 5,
                champion_id: 157,
                complete: false,
                delay_ms: 1000,
            })
        );
    }

    #[test]
    fn aram_bench_swap_respects_priority_and_grab_delay() {
        let mut config = AutomationConfig::default();
        config.aram_bench_swap_enabled = true;
        config.aram_bench_champions = vec![103, 99];
        config.aram_bench_grab_delay_seconds = 2;

        let session = json!({
            "localPlayerCellId": 2,
            "benchEnabled": true,
            "benchChampions": [{ "championId": 99 }],
            "myTeam": [{ "cellId": 2, "championId": 1 }],
            "theirTeam": [],
            "actions": []
        });

        let mut tracker = ChampSelectTracker::default();
        let first = decide_champ_select_action(&config, &session, false, false, &mut tracker, 5000);
        assert_eq!(
            first,
            Some(PlannedChampSelectAction::BenchSwap {
                champion_id: 99,
                delay_ms: 2000,
            })
        );

        // 1500ms 后仅剩余 500ms。
        let second =
            decide_champ_select_action(&config, &session, false, false, &mut tracker, 6500);
        assert_eq!(
            second,
            Some(PlannedChampSelectAction::BenchSwap {
                champion_id: 99,
                delay_ms: 500,
            })
        );

        // 若玩家已持有更高优先级的 103 号英雄，则不降级替换为 99 号。
        let already_better = json!({
            "localPlayerCellId": 2,
            "benchEnabled": true,
            "benchChampions": [{ "championId": 99 }],
            "myTeam": [{ "cellId": 2, "championId": 103 }],
            "theirTeam": [],
            "actions": []
        });
        assert_eq!(
            decide_champ_select_action(&config, &already_better, false, false, &mut tracker, 9000),
            None
        );
    }
}
