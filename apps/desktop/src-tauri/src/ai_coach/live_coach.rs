use super::config::AiCoachConfig;
use super::review_digest::format_time_mm_ss;
use reqwest::Client;
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashSet, sync::OnceLock, time::Duration};

pub const LIVE_CLIENT_ALL_GAME_DATA_URL: &str = "https://127.0.0.1:2999/liveclientdata/allgamedata";

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LivePlayerEntry {
    pub riot_id: String,
    pub champion_name: String,
    pub team: String,
    pub position: String,
    pub level: i64,
    pub kills: i64,
    pub deaths: i64,
    pub assists: i64,
    pub creep_score: i64,
    pub ward_score: f64,
    pub is_dead: bool,
    pub respawn_timer: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveEventEntry {
    pub event_id: i64,
    pub event_name: String,
    pub event_time: f64,
    pub killer_name: Option<String>,
    pub dragon_type: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveGameTelemetry {
    pub game_mode: String,
    pub game_time_seconds: f64,
    pub game_time_label: String,
    pub active_player_name: String,
    pub active_champion_name: String,
    pub active_position: String,
    pub active_level: i64,
    pub current_gold: i64,
    pub kills: i64,
    pub deaths: i64,
    pub assists: i64,
    pub creep_score: i64,
    pub is_dead: bool,
    pub respawn_timer: f64,
    pub players: Vec<LivePlayerEntry>,
    pub events: Vec<LiveEventEntry>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachVoiceCue {
    pub id: String,
    pub category: String,
    pub priority: String,
    pub game_time_seconds: i64,
    pub time_label: String,
    pub text: String,
    pub source: String,
    pub created_at: i64,
}

static LIVE_HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

fn live_client_http() -> &'static Client {
    LIVE_HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .danger_accept_invalid_certs(true)
            .no_proxy()
            .timeout(Duration::from_millis(1_500))
            .build()
            .expect("live client HTTP client initialization must succeed")
    })
}

pub async fn fetch_live_game_telemetry() -> Result<LiveGameTelemetry, String> {
    let response = live_client_http()
        .get(LIVE_CLIENT_ALL_GAME_DATA_URL)
        .send()
        .await
        .map_err(|_| "未检测到正在进行的局内对局（Live Client 2999 不可达）".to_owned())?;
    if !response.status().is_success() {
        return Err(format!(
            "局内 Live Client 接口返回 HTTP {}",
            response.status().as_u16()
        ));
    }
    let payload: Value = response
        .json()
        .await
        .map_err(|_| "解析局内 Live Client 数据失败".to_owned())?;
    parse_live_game_telemetry(&payload)
}

pub fn parse_live_game_telemetry(payload: &Value) -> Result<LiveGameTelemetry, String> {
    let game_data = payload
        .get("gameData")
        .ok_or_else(|| "局内数据缺少 gameData".to_owned())?;
    let game_time_seconds = game_data
        .get("gameTime")
        .and_then(Value::as_f64)
        .unwrap_or(0.0)
        .max(0.0);
    let game_mode = game_data
        .get("gameMode")
        .and_then(Value::as_str)
        .unwrap_or("CLASSIC")
        .to_owned();

    let active_player = payload.get("activePlayer");
    let active_name = active_player
        .and_then(|p| p.get("riotId").or_else(|| p.get("summonerName")))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_owned();
    let active_level = active_player
        .and_then(|p| p.get("level"))
        .and_then(Value::as_i64)
        .unwrap_or(1);
    let current_gold = active_player
        .and_then(|p| p.get("currentGold"))
        .and_then(Value::as_f64)
        .map(|v| v.floor() as i64)
        .unwrap_or(0);

    let mut players = Vec::new();
    let mut active_entry: Option<LivePlayerEntry> = None;

    if let Some(list) = payload.get("allPlayers").and_then(Value::as_array) {
        for item in list {
            let riot_id = item
                .get("riotId")
                .or_else(|| item.get("summonerName"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_owned();
            let scores = item.get("scores");
            let entry = LivePlayerEntry {
                riot_id: riot_id.clone(),
                champion_name: item
                    .get("championName")
                    .and_then(Value::as_str)
                    .unwrap_or("未知英雄")
                    .to_owned(),
                team: item
                    .get("team")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_owned(),
                position: item
                    .get("position")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_ascii_uppercase(),
                level: item.get("level").and_then(Value::as_i64).unwrap_or(1),
                kills: scores
                    .and_then(|s| s.get("kills"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0),
                deaths: scores
                    .and_then(|s| s.get("deaths"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0),
                assists: scores
                    .and_then(|s| s.get("assists"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0),
                creep_score: scores
                    .and_then(|s| s.get("creepScore"))
                    .and_then(Value::as_i64)
                    .unwrap_or(0),
                ward_score: scores
                    .and_then(|s| s.get("wardScore"))
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0),
                is_dead: item.get("isDead").and_then(Value::as_bool).unwrap_or(false),
                respawn_timer: item
                    .get("respawnTimer")
                    .and_then(Value::as_f64)
                    .unwrap_or(0.0),
            };
            if active_entry.is_none()
                && !active_name.is_empty()
                && (entry.riot_id.eq_ignore_ascii_case(&active_name)
                    || item
                        .get("summonerName")
                        .and_then(Value::as_str)
                        .is_some_and(|s| s.eq_ignore_ascii_case(&active_name)))
            {
                active_entry = Some(entry.clone());
            }
            players.push(entry);
        }
    }

    let events = payload
        .pointer("/events/Events")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|ev| LiveEventEntry {
                    event_id: ev.get("EventID").and_then(Value::as_i64).unwrap_or(-1),
                    event_name: ev
                        .get("EventName")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_owned(),
                    event_time: ev.get("EventTime").and_then(Value::as_f64).unwrap_or(0.0),
                    killer_name: ev
                        .get("KillerName")
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                    dragon_type: ev
                        .get("DragonType")
                        .and_then(Value::as_str)
                        .map(str::to_owned),
                })
                .collect()
        })
        .unwrap_or_default();

    let active_ref = active_entry.as_ref().or_else(|| players.first());

    Ok(LiveGameTelemetry {
        game_mode,
        game_time_seconds,
        game_time_label: format_time_mm_ss(game_time_seconds as i64),
        active_player_name: active_name,
        active_champion_name: active_ref
            .map(|p| p.champion_name.clone())
            .unwrap_or_else(|| "当前英雄".to_owned()),
        active_position: active_ref.map(|p| p.position.clone()).unwrap_or_default(),
        active_level,
        current_gold,
        kills: active_ref.map(|p| p.kills).unwrap_or(0),
        deaths: active_ref.map(|p| p.deaths).unwrap_or(0),
        assists: active_ref.map(|p| p.assists).unwrap_or(0),
        creep_score: active_ref.map(|p| p.creep_score).unwrap_or(0),
        is_dead: active_ref.map(|p| p.is_dead).unwrap_or(false),
        respawn_timer: active_ref.map(|p| p.respawn_timer).unwrap_or(0.0),
        players,
        events,
    })
}

#[derive(Default)]
pub struct LiveCoachEngine {
    announced_milestones: HashSet<String>,
    seen_event_ids: HashSet<i64>,
    was_dead: bool,
    last_game_time: f64,
    initialized_events: bool,
}

#[derive(Clone, Debug)]
pub struct LiveEvaluationOutput {
    pub cues: Vec<CoachVoiceCue>,
    pub should_request_death_llm: bool,
}

impl LiveCoachEngine {
    pub fn reset(&mut self) {
        self.announced_milestones.clear();
        self.seen_event_ids.clear();
        self.was_dead = false;
        self.last_game_time = 0.0;
        self.initialized_events = false;
    }

    pub fn evaluate(
        &mut self,
        telemetry: &LiveGameTelemetry,
        config: &AiCoachConfig,
    ) -> LiveEvaluationOutput {
        // 若对局时钟明显回退，则判定为进入了新对局
        if telemetry.game_time_seconds + 15.0 < self.last_game_time {
            self.reset();
        }
        self.last_game_time = telemetry.game_time_seconds;

        let mut cues = Vec::new();
        let mut should_request_death_llm = false;
        let now_sec = telemetry.game_time_seconds as i64;
        let is_classic = telemetry.game_mode == "CLASSIC";
        let is_support = telemetry.active_position == "UTILITY";

        // 首次轮询先记录已有事件，避免局中开启时刷屏播报历史事件
        if !self.initialized_events {
            for ev in &telemetry.events {
                if ev.event_id >= 0 {
                    self.seen_event_ids.insert(ev.event_id);
                }
            }
            self.initialized_events = true;
            self.was_dead = telemetry.is_dead;
        }

        // 1) 开局站位提醒
        if is_classic
            && config.cue_objectives_enabled
            && (25..=65).contains(&now_sec)
            && self.announced_milestones.insert("opening".to_owned())
        {
            cues.push(make_cue(
                "opening",
                "normal",
                now_sec,
                "开局注意站位防守野区入口，避免无视野被一级入侵。",
                "rule",
            ));
        }

        // 2) 即将刷新的中立资源计时提醒（提前 45 秒）
        if is_classic && config.cue_objectives_enabled {
            let objective_windows: [(&str, i64, i64, &str); 4] = [
                (
                    "dragon-spawn",
                    255,
                    290,
                    "距离第一条小龙刷新还有约 45 秒，记得提前推线回城补状态并抢占下河道视野。",
                ),
                (
                    "grubs-spawn",
                    315,
                    350,
                    "虚空巢虫即将刷新，上中野提前处理兵线准备靠拢上河道。",
                ),
                (
                    "herald-spawn",
                    795,
                    830,
                    "峡谷先锋即将刷新，注意上河道视野与先锋团先手位置。",
                ),
                (
                    "baron-spawn",
                    1155,
                    1190,
                    "大龙即将刷新，接下来优先买真眼控上半区视野，下路带线切勿过深。",
                ),
            ];
            for (key, start_s, end_s, text) in objective_windows {
                if now_sec >= start_s
                    && now_sec <= end_s
                    && self.announced_milestones.insert(key.to_owned())
                {
                    cues.push(make_cue("objective", "high", now_sec, text, "rule"));
                }
            }
        }

        // 3) 10:00 与 15:00 节点的补刀节奏检查
        if is_classic && !is_support && config.cue_cs_pace_enabled {
            for (key, target_min, start_s, end_s) in [
                ("cs-10", 10_i64, 600_i64, 635_i64),
                ("cs-15", 15_i64, 900_i64, 935_i64),
            ] {
                if now_sec >= start_s
                    && now_sec <= end_s
                    && self.announced_milestones.insert(key.to_owned())
                {
                    let cspm = telemetry.creep_score as f64 / target_min as f64;
                    let text = if cspm >= 7.0 {
                        format!(
                            "{} 分钟补刀 {}，每分钟 {:.1} 刀，发育节奏很稳，继续保持。",
                            target_min, telemetry.creep_score, cspm
                        )
                    } else if cspm >= 5.5 {
                        format!(
                            "{} 分钟补刀 {}，节奏中等，回城前尽量处理好炮车波。",
                            target_min, telemetry.creep_score
                        )
                    } else {
                        format!(
                            "{} 分钟补刀 {}，发育偏慢，接下来优先吃稳兵线少打无收益小团。",
                            target_min, telemetry.creep_score
                        )
                    };
                    cues.push(make_cue("cs-pace", "normal", now_sec, &text, "rule"));
                }
            }
        }

        // 4) 增量史诗级野怪事件
        if config.cue_objectives_enabled {
            for ev in &telemetry.events {
                if ev.event_id < 0 || !self.seen_event_ids.insert(ev.event_id) {
                    continue;
                }
                match ev.event_name.as_str() {
                    "DragonKill" => {
                        cues.push(make_cue(
                            "epic-event",
                            "normal",
                            now_sec,
                            "元素小龙已被击杀，下一条小龙将在 5 分钟后刷新，注意及时转线收资源。",
                            "rule",
                        ));
                    }
                    "BaronKill" => {
                        cues.push(make_cue(
                            "epic-event",
                            "high",
                            now_sec,
                            "纳什男爵已被击杀，立刻调整兵线与防守阵型，大龙增益持续 3 分钟。",
                            "rule",
                        ));
                    }
                    "HeraldKill" => {
                        cues.push(make_cue(
                            "epic-event",
                            "normal",
                            now_sec,
                            "峡谷先锋已被拿下，注意防备对手抱团撞塔。",
                            "rule",
                        ));
                    }
                    _ => {}
                }
            }
        }

        // 5) 阵亡黑屏期的冷静复盘提示（绝不打断实时交战）
        if config.cue_death_review_enabled && telemetry.is_dead && !self.was_dead {
            if telemetry.respawn_timer >= 8.0 {
                if config.cue_death_use_llm && config.can_call_llm() {
                    should_request_death_llm = true;
                } else {
                    let gold_hint = if telemetry.current_gold >= 1300 {
                        format!(
                            "身上已有 {} 金币，复活立刻补出核心小件并带颗真眼。",
                            telemetry.current_gold
                        )
                    } else {
                        "复活后先看敌方打野位置再压线，别急着无视野反打。".to_owned()
                    };
                    cues.push(make_cue(
                        "death-review",
                        "normal",
                        now_sec,
                        &format!("稳住心态，{gold_hint}"),
                        "rule",
                    ));
                }
            }
        }
        self.was_dead = telemetry.is_dead;

        LiveEvaluationOutput {
            cues,
            should_request_death_llm,
        }
    }
}

pub fn make_cue(
    category: &str,
    priority: &str,
    game_time_seconds: i64,
    text: &str,
    source: &str,
) -> CoachVoiceCue {
    CoachVoiceCue {
        id: uuid::Uuid::new_v4().to_string(),
        category: category.to_owned(),
        priority: priority.to_owned(),
        game_time_seconds,
        time_label: format_time_mm_ss(game_time_seconds),
        text: text.to_owned(),
        source: source.to_owned(),
        created_at: chrono::Utc::now().timestamp_millis(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parses_live_client_payload_and_triggers_objective_cs_and_death_cues() {
        let mut engine = LiveCoachEngine::default();
        let config = AiCoachConfig {
            voice_coach_enabled: true,
            ..Default::default()
        };

        let sample_4m20 = parse_live_game_telemetry(&json!({
            "gameData": { "gameMode": "CLASSIC", "gameTime": 265.0 },
            "activePlayer": { "riotId": "Hero#CN1", "level": 5, "currentGold": 950.5 },
            "allPlayers": [{
                "riotId": "Hero#CN1",
                "championName": "Yasuo",
                "team": "ORDER",
                "position": "MIDDLE",
                "level": 5,
                "isDead": false,
                "respawnTimer": 0.0,
                "scores": { "kills": 1, "deaths": 0, "assists": 1, "creepScore": 36, "wardScore": 3.0 }
            }],
            "events": { "Events": [{ "EventID": 0, "EventName": "GameStart", "EventTime": 0.0 }] }
        }))
        .unwrap();

        let out1 = engine.evaluate(&sample_4m20, &config);
        assert_eq!(out1.cues.len(), 1);
        assert_eq!(out1.cues[0].category, "objective");
        assert!(out1.cues[0].text.contains("小龙"));

        // 同一时间窗口内的第二次轮询不得重复触发
        let out_dup = engine.evaluate(&sample_4m20, &config);
        assert!(out_dup.cues.is_empty());

        // 进入阵亡状态且复活时间 >= 8 秒时触发冷静复盘提示
        let mut dead_sample = sample_4m20.clone();
        dead_sample.game_time_seconds = 610.0;
        dead_sample.creep_score = 72;
        dead_sample.is_dead = true;
        dead_sample.respawn_timer = 18.0;
        dead_sample.current_gold = 1450;

        let out2 = engine.evaluate(&dead_sample, &config);
        assert!(out2.cues.iter().any(|c| c.category == "cs-pace"));
        assert!(out2.cues.iter().any(|c| c.category == "death-review"));
    }
}
