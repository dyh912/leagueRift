use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusPlayerDigest {
    pub puuid: String,
    pub participant_id: i64,
    pub riot_id: String,
    pub champion_id: i64,
    pub champion_name: String,
    pub team_id: i64,
    pub position: String,
    pub win: bool,
    pub kills: i64,
    pub deaths: i64,
    pub assists: i64,
    pub kda: f64,
    pub kill_participation_pct: f64,
    pub cs: i64,
    pub cs_per_min: f64,
    pub gold_earned: i64,
    pub gold_per_min: f64,
    pub damage_to_champions: i64,
    pub damage_per_min: f64,
    pub damage_share_pct: f64,
    pub damage_taken: i64,
    pub damage_taken_share_pct: f64,
    pub vision_score: i64,
    pub vision_per_min: f64,
    pub wards_placed: i64,
    pub wards_killed: i64,
    pub turret_damage: i64,
    pub objective_damage: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaneCheckpoint {
    pub minute: i64,
    pub cs: i64,
    pub opponent_cs: Option<i64>,
    pub cs_diff: Option<i64>,
    pub gold: i64,
    pub opponent_gold: Option<i64>,
    pub gold_diff: Option<i64>,
    pub level: i64,
    pub opponent_level: Option<i64>,
    pub opponent_champion_id: Option<i64>,
    pub opponent_champion_name: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeathEventDigest {
    pub timestamp_ms: i64,
    pub time_label: String,
    pub zone: String,
    pub killer_champion_id: Option<i64>,
    pub killer_champion_name: String,
    pub assisters_count: usize,
    pub isolated: bool,
    pub objective_lost_after: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectiveSummary {
    pub ally_dragons: i64,
    pub enemy_dragons: i64,
    pub ally_grubs: i64,
    pub enemy_grubs: i64,
    pub ally_heralds: i64,
    pub enemy_heralds: i64,
    pub ally_barons: i64,
    pub enemy_barons: i64,
    pub ally_plates: i64,
    pub enemy_plates: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachPoint {
    pub severity: String,
    pub time_label: Option<String>,
    pub title: String,
    pub detail: String,
    pub action_item: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchReviewDigest {
    pub game_id: String,
    pub game_mode: String,
    pub queue_id: i64,
    pub duration_seconds: i64,
    pub duration_label: String,
    pub timeline_available: bool,
    pub focus_player: FocusPlayerDigest,
    pub team_kills: i64,
    pub enemy_kills: i64,
    pub lane_checkpoints: Vec<LaneCheckpoint>,
    pub death_ledger: Vec<DeathEventDigest>,
    pub objectives: ObjectiveSummary,
    pub summary_headline: String,
    pub highlights: Vec<String>,
    pub improvement_points: Vec<CoachPoint>,
    pub next_game_checklist: Vec<String>,
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

fn num_i64(obj: &Value, key: &str) -> i64 {
    obj.get(key)
        .and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_u64().map(|n| n as i64))
                .or_else(|| v.as_f64().map(|n| n as i64))
                .or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok()))
        })
        .unwrap_or(0)
}

fn opt_str<'a>(obj: &'a Value, key: &str) -> Option<&'a str> {
    obj.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn stat_i64(participant: &Value, key: &str) -> i64 {
    if let Some(stats) = participant.get("stats").filter(|v| v.is_object()) {
        if stats.get(key).is_some() {
            return num_i64(stats, key);
        }
    }
    num_i64(participant, key)
}

fn stat_bool(participant: &Value, key: &str) -> bool {
    participant
        .get("stats")
        .and_then(|s| s.get(key))
        .and_then(Value::as_bool)
        .or_else(|| participant.get(key).and_then(Value::as_bool))
        .unwrap_or(false)
}

pub fn format_time_mm_ss(seconds: i64) -> String {
    let clamped = seconds.max(0);
    format!("{:02}:{:02}", clamped / 60, clamped % 60)
}

pub fn normalize_position(participant: &Value) -> String {
    let raw = opt_str(participant, "teamPosition")
        .or_else(|| opt_str(participant, "individualPosition"))
        .or_else(|| participant.get("timeline").and_then(|t| opt_str(t, "lane")))
        .unwrap_or("")
        .to_ascii_uppercase();
    match raw.as_str() {
        "TOP" => "TOP",
        "JUNGLE" => "JUNGLE",
        "MIDDLE" | "MID" => "MIDDLE",
        "BOTTOM" | "BOT" | "CARRY" => "BOTTOM",
        "UTILITY" | "SUPPORT" => "UTILITY",
        _ => "UNKNOWN",
    }
    .to_owned()
}

pub fn position_label(position: &str) -> &'static str {
    match position {
        "TOP" => "上单",
        "JUNGLE" => "打野",
        "MIDDLE" => "中单",
        "BOTTOM" => "下路",
        "UTILITY" => "辅助",
        _ => "自由位",
    }
}

pub fn classify_sr_zone(x: i64, y: i64) -> &'static str {
    if x <= 0 && y <= 0 {
        return "未知区域";
    }
    if x < 3400 && y < 3400 {
        return "蓝色方高地";
    }
    if x > 11400 && y > 11400 {
        return "红色方高地";
    }
    if (x - 4900).abs() < 1500 && (y - 10100).abs() < 1500 {
        return "大龙/巢虫河道";
    }
    if (x - 9900).abs() < 1500 && (y - 4500).abs() < 1500 {
        return "小龙河道";
    }
    if (x + y - 14800).abs() < 1700 {
        return "河道区域";
    }
    if x < 3800 || y > 11000 {
        return "上路边线";
    }
    if y < 3800 || x > 11000 {
        return "下路边线";
    }
    if (x - y).abs() < 1800 {
        return "中路兵线";
    }
    if x + y < 14800 {
        return "蓝色方野区";
    }
    "红色方野区"
}

fn participant_puuid(participant: &Value, identities: &HashMap<i64, Value>) -> String {
    if let Some(p) = opt_str(participant, "puuid") {
        return p.to_owned();
    }
    let pid = num_i64(participant, "participantId");
    identities
        .get(&pid)
        .and_then(|id| id.get("player"))
        .and_then(|p| opt_str(p, "puuid"))
        .unwrap_or("")
        .to_owned()
}

fn participant_riot_id(participant: &Value, identities: &HashMap<i64, Value>) -> String {
    let pid = num_i64(participant, "participantId");
    let player_obj = identities.get(&pid).and_then(|id| id.get("player"));
    let game_name = opt_str(participant, "riotIdGameName")
        .or_else(|| player_obj.and_then(|p| opt_str(p, "gameName")))
        .or_else(|| player_obj.and_then(|p| opt_str(p, "summonerName")))
        .or_else(|| opt_str(participant, "summonerName"))
        .unwrap_or("未知玩家");
    let tag_line = opt_str(participant, "riotIdTagline")
        .or_else(|| player_obj.and_then(|p| opt_str(p, "tagLine")));
    match tag_line {
        Some(tag) => format!("{game_name}#{tag}"),
        None => game_name.to_owned(),
    }
}

fn resolve_champion_name(
    champion_id: i64,
    participant: Option<&Value>,
    champion_names: Option<&HashMap<i64, String>>,
) -> String {
    if let Some(name) = champion_names.and_then(|map| map.get(&champion_id)) {
        if !name.trim().is_empty() {
            return name.clone();
        }
    }
    if let Some(name) = participant.and_then(|p| opt_str(p, "championName")) {
        return name.to_owned();
    }
    if champion_id > 0 {
        format!("英雄#{champion_id}")
    } else {
        "未知英雄".to_owned()
    }
}

pub fn extract_match_review_digest(
    game_id: &str,
    game: &Value,
    timeline: Option<&Value>,
    focus_puuid: Option<&str>,
    champion_names: Option<&HashMap<i64, String>>,
) -> Result<MatchReviewDigest, String> {
    let participants = game
        .get("participants")
        .and_then(Value::as_array)
        .filter(|arr| !arr.is_empty())
        .ok_or_else(|| "对局缺少玩家数据，无法生成复盘摘要".to_owned())?;

    let mut identities: HashMap<i64, Value> = HashMap::new();
    if let Some(arr) = game.get("participantIdentities").and_then(Value::as_array) {
        for item in arr {
            let pid = num_i64(item, "participantId");
            if pid > 0 {
                identities.insert(pid, item.clone());
            }
        }
    }

    let normalized_focus = focus_puuid
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_ascii_lowercase);

    let focus = normalized_focus
        .as_deref()
        .and_then(|target| {
            participants
                .iter()
                .find(|p| participant_puuid(p, &identities).eq_ignore_ascii_case(target))
        })
        .unwrap_or(&participants[0]);

    let focus_pid = num_i64(focus, "participantId");
    let focus_team_id = num_i64(focus, "teamId");
    let focus_champ_id = num_i64(focus, "championId");
    let focus_position = normalize_position(focus);

    let raw_duration = num_i64(game, "gameDuration");
    let duration_seconds = if raw_duration > 100_000 {
        raw_duration / 1000
    } else {
        raw_duration.max(60)
    };
    let duration_minutes = (duration_seconds as f64 / 60.0).max(1.0);

    let game_mode = opt_str(game, "gameMode").unwrap_or("CLASSIC").to_owned();
    let queue_id = num_i64(game, "queueId");

    let mut team_kills = 0_i64;
    let mut enemy_kills = 0_i64;
    let mut team_damage = 0_i64;
    let mut team_damage_taken = 0_i64;
    let mut pid_to_team: HashMap<i64, i64> = HashMap::new();
    let mut pid_to_champ: HashMap<i64, (i64, String)> = HashMap::new();

    for p in participants {
        let pid = num_i64(p, "participantId");
        let tid = num_i64(p, "teamId");
        let cid = num_i64(p, "championId");
        pid_to_team.insert(pid, tid);
        pid_to_champ.insert(
            pid,
            (cid, resolve_champion_name(cid, Some(p), champion_names)),
        );
        let k = stat_i64(p, "kills");
        if tid == focus_team_id {
            team_kills += k;
            team_damage += stat_i64(p, "totalDamageDealtToChampions");
            team_damage_taken += stat_i64(p, "totalDamageTaken");
        } else {
            enemy_kills += k;
        }
    }

    let kills = stat_i64(focus, "kills");
    let deaths = stat_i64(focus, "deaths");
    let assists = stat_i64(focus, "assists");
    let kda = if deaths == 0 {
        (kills + assists) as f64
    } else {
        (kills + assists) as f64 / deaths as f64
    };
    let kill_participation_pct = if team_kills > 0 {
        ((kills + assists) as f64 * 100.0 / team_kills as f64).min(100.0)
    } else {
        0.0
    };
    let cs = stat_i64(focus, "totalMinionsKilled") + stat_i64(focus, "neutralMinionsKilled");
    let cs_per_min = cs as f64 / duration_minutes;
    let gold_earned = stat_i64(focus, "goldEarned");
    let gold_per_min = gold_earned as f64 / duration_minutes;
    let damage_to_champions = stat_i64(focus, "totalDamageDealtToChampions");
    let damage_per_min = damage_to_champions as f64 / duration_minutes;
    let damage_share_pct = if team_damage > 0 {
        damage_to_champions as f64 * 100.0 / team_damage as f64
    } else {
        0.0
    };
    let damage_taken = stat_i64(focus, "totalDamageTaken");
    let damage_taken_share_pct = if team_damage_taken > 0 {
        damage_taken as f64 * 100.0 / team_damage_taken as f64
    } else {
        0.0
    };
    let vision_score = stat_i64(focus, "visionScore");
    let vision_per_min = vision_score as f64 / duration_minutes;
    let wards_placed = stat_i64(focus, "wardsPlaced");
    let wards_killed = stat_i64(focus, "wardsKilled");
    let turret_damage = stat_i64(focus, "damageDealtToTurrets");
    let objective_damage = stat_i64(focus, "damageDealtToObjectives");
    let win = stat_bool(focus, "win");

    let focus_player = FocusPlayerDigest {
        puuid: participant_puuid(focus, &identities),
        participant_id: focus_pid,
        riot_id: participant_riot_id(focus, &identities),
        champion_id: focus_champ_id,
        champion_name: resolve_champion_name(focus_champ_id, Some(focus), champion_names),
        team_id: focus_team_id,
        position: focus_position.clone(),
        win,
        kills,
        deaths,
        assists,
        kda: round1(kda),
        kill_participation_pct: round1(kill_participation_pct),
        cs,
        cs_per_min: round1(cs_per_min),
        gold_earned,
        gold_per_min: round1(gold_per_min),
        damage_to_champions,
        damage_per_min: round1(damage_per_min),
        damage_share_pct: round1(damage_share_pct),
        damage_taken,
        damage_taken_share_pct: round1(damage_taken_share_pct),
        vision_score,
        vision_per_min: round1(vision_per_min),
        wards_placed,
        wards_killed,
        turret_damage,
        objective_damage,
    };

    // 若已知分路位置，则查找对位对手
    let opponent_pid = if focus_position != "UNKNOWN" {
        participants
            .iter()
            .find(|p| {
                num_i64(p, "teamId") != focus_team_id && normalize_position(p) == focus_position
            })
            .map(|p| num_i64(p, "participantId"))
    } else {
        None
    };

    let frames = timeline
        .and_then(|t| t.get("frames"))
        .and_then(Value::as_array)
        .filter(|arr| !arr.is_empty());
    let timeline_available = frames.is_some();

    let mut lane_checkpoints = Vec::new();
    let mut death_ledger = Vec::new();
    let mut objectives = ObjectiveSummary::default();

    if let Some(frames) = frames {
        // 1) 按时间顺序收集所有事件，用于中立资源关联与阵亡账本分析
        let mut all_events: Vec<&Value> = Vec::new();
        for frame in frames {
            if let Some(events) = frame.get("events").and_then(Value::as_array) {
                for ev in events {
                    all_events.push(ev);
                }
            }
        }

        // 中立资源统计
        for ev in &all_events {
            let ev_type = opt_str(ev, "type").unwrap_or("");
            match ev_type {
                "ELITE_MONSTER_KILL" => {
                    let killer_team = num_i64(ev, "killerTeamId");
                    let resolved_team = if killer_team > 0 {
                        killer_team
                    } else {
                        let kid = num_i64(ev, "killerId");
                        pid_to_team.get(&kid).copied().unwrap_or(0)
                    };
                    let is_ally = resolved_team == focus_team_id;
                    let mtype = opt_str(ev, "monsterType").unwrap_or("");
                    match mtype {
                        "DRAGON" => {
                            if is_ally {
                                objectives.ally_dragons += 1;
                            } else if resolved_team > 0 {
                                objectives.enemy_dragons += 1;
                            }
                        }
                        "HORDE" => {
                            if is_ally {
                                objectives.ally_grubs += 1;
                            } else if resolved_team > 0 {
                                objectives.enemy_grubs += 1;
                            }
                        }
                        "RIFTHERALD" => {
                            if is_ally {
                                objectives.ally_heralds += 1;
                            } else if resolved_team > 0 {
                                objectives.enemy_heralds += 1;
                            }
                        }
                        "BARON_NASHOR" => {
                            if is_ally {
                                objectives.ally_barons += 1;
                            } else if resolved_team > 0 {
                                objectives.enemy_barons += 1;
                            }
                        }
                        _ => {}
                    }
                }
                "TURRET_PLATE_DESTROYED" => {
                    let team_destroyed = num_i64(ev, "teamId");
                    if team_destroyed == focus_team_id {
                        objectives.enemy_plates += 1;
                    } else if team_destroyed > 0 {
                        objectives.ally_plates += 1;
                    }
                }
                _ => {}
            }
        }

        // 2) 10 分钟与 14 分钟对线期检查点
        for target_min in [10_i64, 14_i64] {
            if duration_seconds < target_min * 60 {
                continue;
            }
            let target_ms = target_min * 60_000;
            let best_frame = frames
                .iter()
                .min_by_key(|f| (num_i64(f, "timestamp") - target_ms).abs());
            let Some(frame) = best_frame else {
                continue;
            };
            if (num_i64(frame, "timestamp") - target_ms).abs() > 90_000 {
                continue;
            }
            let Some(pframes) = frame.get("participantFrames").and_then(Value::as_object) else {
                continue;
            };
            let Some(my_pf) = pframes.get(&focus_pid.to_string()) else {
                continue;
            };
            let my_cs = num_i64(my_pf, "minionsKilled") + num_i64(my_pf, "jungleMinionsKilled");
            let my_gold = num_i64(my_pf, "totalGold");
            let my_level = num_i64(my_pf, "level");
            let opp_pf = opponent_pid.and_then(|opid| pframes.get(&opid.to_string()));
            let opp_cs =
                opp_pf.map(|pf| num_i64(pf, "minionsKilled") + num_i64(pf, "jungleMinionsKilled"));
            let opp_gold = opp_pf.map(|pf| num_i64(pf, "totalGold"));
            let opp_level = opp_pf.map(|pf| num_i64(pf, "level"));
            let (opp_cid, opp_cname) = opponent_pid
                .and_then(|opid| pid_to_champ.get(&opid))
                .map(|(cid, name)| (Some(*cid), Some(name.clone())))
                .unwrap_or((None, None));

            lane_checkpoints.push(LaneCheckpoint {
                minute: target_min,
                cs: my_cs,
                opponent_cs: opp_cs,
                cs_diff: opp_cs.map(|v| my_cs - v),
                gold: my_gold,
                opponent_gold: opp_gold,
                gold_diff: opp_gold.map(|v| my_gold - v),
                level: my_level,
                opponent_level: opp_level,
                opponent_champion_id: opp_cid,
                opponent_champion_name: opp_cname,
            });
        }

        // 3) 阵亡账本及后续 60 秒中立资源丢失归因
        for ev in &all_events {
            if opt_str(ev, "type") != Some("CHAMPION_KILL") {
                continue;
            }
            if num_i64(ev, "victimId") != focus_pid {
                continue;
            }
            let ts = num_i64(ev, "timestamp");
            let killer_id = num_i64(ev, "killerId");
            let assisters_count = ev
                .get("assistingParticipantIds")
                .and_then(Value::as_array)
                .map(Vec::len)
                .unwrap_or(0);
            let pos = ev.get("position");
            let x = pos.map(|p| num_i64(p, "x")).unwrap_or(0);
            let y = pos.map(|p| num_i64(p, "y")).unwrap_or(0);
            let zone = if game_mode == "CLASSIC" {
                classify_sr_zone(x, y).to_owned()
            } else {
                "团战区域".to_owned()
            };
            let (killer_cid, killer_name) = pid_to_champ
                .get(&killer_id)
                .map(|(cid, name)| (Some(*cid), name.clone()))
                .unwrap_or((None, "防御塔/野怪".to_owned()));

            let objective_lost_after = all_events.iter().find_map(|later| {
                let lts = num_i64(later, "timestamp");
                if lts < ts || lts > ts + 65_000 {
                    return None;
                }
                match opt_str(later, "type") {
                    Some("ELITE_MONSTER_KILL") => {
                        let kt = num_i64(later, "killerTeamId");
                        let resolved = if kt > 0 {
                            kt
                        } else {
                            pid_to_team
                                .get(&num_i64(later, "killerId"))
                                .copied()
                                .unwrap_or(0)
                        };
                        if resolved > 0 && resolved != focus_team_id {
                            let label = match opt_str(later, "monsterType").unwrap_or("") {
                                "BARON_NASHOR" => "丢掉纳什男爵",
                                "DRAGON" => "丢掉元素小龙",
                                "RIFTHERALD" => "丢掉峡谷先锋",
                                "HORDE" => "丢掉虚空巢虫",
                                _ => "丢掉中立资源",
                            };
                            return Some(format!("{}（{}）", label, format_time_mm_ss(lts / 1000)));
                        }
                        None
                    }
                    Some("BUILDING_KILL") => {
                        if num_i64(later, "teamId") == focus_team_id {
                            return Some(format!(
                                "丢掉防御塔（{}）",
                                format_time_mm_ss(lts / 1000)
                            ));
                        }
                        None
                    }
                    _ => None,
                }
            });

            death_ledger.push(DeathEventDigest {
                timestamp_ms: ts,
                time_label: format_time_mm_ss(ts / 1000),
                zone,
                killer_champion_id: killer_cid,
                killer_champion_name: killer_name,
                assisters_count,
                isolated: assisters_count >= 2,
                objective_lost_after,
            });
        }
    }

    let (summary_headline, highlights, improvement_points, next_game_checklist) =
        build_deterministic_coaching(
            &focus_player,
            &game_mode,
            duration_seconds,
            &lane_checkpoints,
            &death_ledger,
            &objectives,
        );

    Ok(MatchReviewDigest {
        game_id: game_id.to_owned(),
        game_mode,
        queue_id,
        duration_seconds,
        duration_label: format_time_mm_ss(duration_seconds),
        timeline_available,
        focus_player,
        team_kills,
        enemy_kills,
        lane_checkpoints,
        death_ledger,
        objectives,
        summary_headline,
        highlights,
        improvement_points,
        next_game_checklist,
    })
}

fn build_deterministic_coaching(
    player: &FocusPlayerDigest,
    game_mode: &str,
    duration_seconds: i64,
    checkpoints: &[LaneCheckpoint],
    deaths: &[DeathEventDigest],
    objectives: &ObjectiveSummary,
) -> (String, Vec<String>, Vec<CoachPoint>, Vec<String>) {
    let mut highlights = Vec::new();
    let mut points = Vec::new();
    let mut checklist = Vec::new();
    let is_classic = game_mode == "CLASSIC";
    let is_support = player.position == "UTILITY";

    // 优势表现
    if player.kda >= 4.0 {
        highlights.push(format!(
            "生存与击杀效率出色：KDA {:.1}（{}/{}/{}），团战处理稳健。",
            player.kda, player.kills, player.deaths, player.assists
        ));
    }
    if player.kill_participation_pct >= 60.0 {
        highlights.push(format!(
            "参团率高达 {:.1}%，积极参与团队节奏与小规模碰撞。",
            player.kill_participation_pct
        ));
    }
    if !is_support && is_classic && player.cs_per_min >= 7.0 {
        highlights.push(format!(
            "发育效率优秀：场均补刀 {:.1}/分（总计 {} 刀），经济转化稳定。",
            player.cs_per_min, player.cs
        ));
    }
    if player.damage_share_pct >= 27.0 {
        highlights.push(format!(
            "输出核心表现：打出 {} 点英雄伤害，占全队 {:.1}%。",
            player.damage_to_champions, player.damage_share_pct
        ));
    }
    if is_classic && player.vision_per_min >= (if is_support { 1.6 } else { 0.85 }) {
        highlights.push(format!(
            "视野控制到位：视野得分 {}（{:.1}/分，插眼 {} / 排眼 {}）。",
            player.vision_score, player.vision_per_min, player.wards_placed, player.wards_killed
        ));
    }
    if let Some(cp14) = checkpoints.iter().find(|c| c.minute == 14) {
        if cp14.gold_diff.unwrap_or(0) >= 800 {
            highlights.push(format!(
                "14 分钟对线期建立显著优势：领先对位 +{} 金币。",
                cp14.gold_diff.unwrap_or(0)
            ));
        }
    }
    if highlights.is_empty() {
        highlights.push(format!(
            "本局使用 {}（{}）完成 {}/{}/{}，分均经济 {:.0}。",
            player.champion_name,
            position_label(&player.position),
            player.kills,
            player.deaths,
            player.assists,
            player.gold_per_min
        ));
    }

    // 改进点 1：导致中立资源丢失的高代价阵亡
    let costly_deaths: Vec<&DeathEventDigest> = deaths
        .iter()
        .filter(|d| d.objective_lost_after.is_some())
        .collect();
    if let Some(first_costly) = costly_deaths.first() {
        let lost = first_costly
            .objective_lost_after
            .as_deref()
            .unwrap_or("关键资源");
        points.push(CoachPoint {
            severity: "high".to_owned(),
            time_label: Some(first_costly.time_label.clone()),
            title: format!("关键资源窗口前阵亡导致{}", lost),
            detail: format!(
                "{} 在{}被 {} 击杀（{}人协同），随后 60 秒内己方{}。共有 {} 次阵亡直接引发资源或防御塔丢失。",
                first_costly.time_label,
                first_costly.zone,
                first_costly.killer_champion_name,
                first_costly.assisters_count + 1,
                lost,
                costly_deaths.len()
            ),
            action_item: "小龙/大龙刷新前 45 秒避免单独深带或无视野探草，先回城补状态再与队友抱团布控视野。".to_owned(),
        });
        checklist.push("资源刷新前 45 秒停止单带，提前落位做河道视野".to_owned());
    }

    // 改进点 2：时间线显示的对线期劣势
    if let Some(cp) = checkpoints
        .iter()
        .find(|c| c.minute == 14)
        .or_else(|| checkpoints.first())
    {
        if cp.gold_diff.unwrap_or(0) <= -600 || cp.cs_diff.unwrap_or(0) <= -15 {
            let opp_name = cp.opponent_champion_name.as_deref().unwrap_or("对位英雄");
            points.push(CoachPoint {
                severity: "high".to_owned(),
                time_label: Some(format!("{:02}:00", cp.minute)),
                title: format!("{} 分钟对线期落后 {}", cp.minute, opp_name),
                detail: format!(
                    "{} 分钟时补刀 {}（差值 {:+}）、经济 {}（差值 {:+}），前中期装备节奏被压制。",
                    cp.minute,
                    cp.cs,
                    cp.cs_diff.unwrap_or(0),
                    cp.gold,
                    cp.gold_diff.unwrap_or(0)
                ),
                action_item: "前 10 分钟优先处理炮车波与回城兵线节点，劣势对线避免无把握强换血。"
                    .to_owned(),
            });
            checklist.push("前 10 分钟盯紧兵线回城节奏，减少漏刀与无效换血".to_owned());
        }
    }

    // 改进点 3：阵亡次数偏高或频繁被多人抓单
    let gank_deaths = deaths.iter().filter(|d| d.isolated).count();
    if player.deaths >= 6 && (player.deaths as f64 / (duration_seconds as f64 / 60.0)) >= 0.23 {
        let first_gank = deaths.iter().find(|d| d.isolated);
        points.push(CoachPoint {
            severity: if player.deaths >= 8 { "high" } else { "medium" }.to_owned(),
            time_label: first_gank.map(|d| d.time_label.clone()),
            title: format!("阵亡次数偏高（{} 次）", player.deaths),
            detail: if gank_deaths > 0 {
                format!(
                    "全场阵亡 {} 次，其中 {} 次为 3 人以上包夹击杀，说明边线推进或游走时对敌方消失信息预警不足。",
                    player.deaths, gank_deaths
                )
            } else {
                format!(
                    "全场阵亡 {} 次，频繁黑屏直接损失兵线经验与地图控制时间。",
                    player.deaths
                )
            },
            action_item: "小地图上看不到敌方打野/中单超过 8 秒时立刻后撤至安全线，不贪最后一层塔皮。".to_owned(),
        });
        checklist.push("敌方中野消失超过 8 秒立即后撤，不贪无视野兵线".to_owned());
    }

    // 改进点 4：补刀节奏（适用于非辅助的常规模式）
    if is_classic && !is_support && player.cs_per_min < 5.8 && points.len() < 4 {
        points.push(CoachPoint {
            severity: "medium".to_owned(),
            time_label: None,
            title: format!("发育节奏偏慢（{:.1} 刀/分）", player.cs_per_min),
            detail: format!(
                "本局 {} 分钟总补刀 {}（{:.1}/分），中后期游走或无目标徘徊导致边线兵线流失。",
                duration_seconds / 60,
                player.cs,
                player.cs_per_min
            ),
            action_item:
                "中期无明确资源团时先处理完边线兵线再靠拢中路，确保每分钟至少稳定吃满 6.5 刀以上。"
                    .to_owned(),
        });
        checklist.push("中期转线前先清完边线兵线，保持 6.5+ 补刀/分钟".to_owned());
    }

    // 改进点 5：视野控制
    if is_classic
        && player.vision_per_min < (if is_support { 1.1 } else { 0.55 })
        && points.len() < 4
    {
        points.push(CoachPoint {
            severity: "low".to_owned(),
            time_label: None,
            title: format!("视野参与偏低（视野分 {}）", player.vision_score),
            detail: format!(
                "本局插眼 {} 个、排眼 {} 个（{:.2} 视野分/分），关键河道与野区入口信息不足。",
                player.wards_placed, player.wards_killed, player.vision_per_min
            ),
            action_item: "每次有余钱 75 金币且格子有空位时补买真眼，放在小龙/大龙入口草丛。"
                .to_owned(),
        });
        checklist.push("中期回城顺手补买真眼并点亮河道入口".to_owned());
    }

    // 改进点 6：中立资源控制差距
    if is_classic
        && (objectives.enemy_dragons - objectives.ally_dragons >= 2
            || objectives.enemy_barons > objectives.ally_barons)
        && points.len() < 4
    {
        points.push(CoachPoint {
            severity: "medium".to_owned(),
            time_label: None,
            title: "团队中立资源控制处于下风".to_owned(),
            detail: format!(
                "本局小龙比 {}:{}、巢虫比 {}:{}、大龙比 {}:{}，资源交换节奏被对手掌握。",
                objectives.ally_dragons,
                objectives.enemy_dragons,
                objectives.ally_grubs,
                objectives.enemy_grubs,
                objectives.ally_barons,
                objectives.enemy_barons
            ),
            action_item:
                "提前 1 分钟推完相邻兵线抢占河道先手，若正面打不过则果断置换另一侧镀层或先锋。"
                    .to_owned(),
        });
    }

    if points.is_empty() {
        points.push(CoachPoint {
            severity: "low".to_owned(),
            time_label: None,
            title: "整体执行稳定，可进一步扩大滚雪球效率".to_owned(),
            detail: format!(
                "核心数据无明显硬伤（KDA {:.1} / 参团 {:.1}% / 补刀 {:.1}/分），可重点复盘中期推进与大龙逼团时机。",
                player.kda, player.kill_participation_pct, player.cs_per_min
            ),
            action_item: "拿到人头优势后立刻把兵线推进塔下，将击杀直接转化为防御塔或中立资源。".to_owned(),
        });
    }

    if checklist.is_empty() {
        checklist.push("保持当前稳健发育节奏，拿到人头后优先转化镀层与小龙".to_owned());
    }

    let result_word = if player.win { "胜利" } else { "惜败" };
    let headline = format!(
        "{}（{}）{} · KDA {:.1} · 参团 {:.0}% · 补刀 {:.1}/分",
        player.champion_name,
        position_label(&player.position),
        result_word,
        player.kda,
        player.kill_participation_pct,
        player.cs_per_min
    );

    (headline, highlights, points, checklist)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn extracts_checkpoints_death_ledger_and_objective_loss() {
        let game = json!({
            "gameMode": "CLASSIC",
            "queueId": 420,
            "gameDuration": 1500,
            "participants": [
                {
                    "participantId": 1,
                    "puuid": "self-puuid",
                    "teamId": 100,
                    "championId": 157,
                    "championName": "Yasuo",
                    "teamPosition": "MIDDLE",
                    "stats": {
                        "win": false,
                        "kills": 4,
                        "deaths": 7,
                        "assists": 3,
                        "totalMinionsKilled": 115,
                        "neutralMinionsKilled": 5,
                        "goldEarned": 9200,
                        "totalDamageDealtToChampions": 16000,
                        "totalDamageTaken": 18000,
                        "visionScore": 10,
                        "wardsPlaced": 4,
                        "wardsKilled": 1,
                        "damageDealtToTurrets": 1200,
                        "damageDealtToObjectives": 2500
                    }
                },
                {
                    "participantId": 6,
                    "puuid": "enemy-mid",
                    "teamId": 200,
                    "championId": 238,
                    "championName": "Zed",
                    "teamPosition": "MIDDLE",
                    "stats": {
                        "win": true,
                        "kills": 9,
                        "deaths": 2,
                        "assists": 5,
                        "totalMinionsKilled": 170,
                        "goldEarned": 12800,
                        "totalDamageDealtToChampions": 24000,
                        "totalDamageTaken": 14000
                    }
                }
            ]
        });

        let timeline = json!({
            "frames": [
                {
                    "timestamp": 600000,
                    "participantFrames": {
                        "1": { "minionsKilled": 58, "jungleMinionsKilled": 0, "totalGold": 3100, "level": 7 },
                        "6": { "minionsKilled": 78, "jungleMinionsKilled": 0, "totalGold": 4050, "level": 8 }
                    },
                    "events": []
                },
                {
                    "timestamp": 840000,
                    "participantFrames": {
                        "1": { "minionsKilled": 82, "jungleMinionsKilled": 0, "totalGold": 4500, "level": 9 },
                        "6": { "minionsKilled": 112, "jungleMinionsKilled": 0, "totalGold": 5900, "level": 10 }
                    },
                    "events": [
                        {
                            "type": "CHAMPION_KILL",
                            "timestamp": 780000,
                            "killerId": 6,
                            "victimId": 1,
                            "assistingParticipantIds": [7, 8],
                            "position": { "x": 9800, "y": 4600 }
                        },
                        {
                            "type": "ELITE_MONSTER_KILL",
                            "timestamp": 805000,
                            "killerTeamId": 200,
                            "monsterType": "DRAGON"
                        }
                    ]
                }
            ]
        });

        let mut names = HashMap::new();
        names.insert(157, "亚索".to_owned());
        names.insert(238, "劫".to_owned());

        let digest = extract_match_review_digest(
            "999001",
            &game,
            Some(&timeline),
            Some("self-puuid"),
            Some(&names),
        )
        .unwrap();

        assert!(digest.timeline_available);
        assert_eq!(digest.focus_player.champion_name, "亚索");
        assert_eq!(digest.lane_checkpoints.len(), 2);
        assert_eq!(digest.lane_checkpoints[0].cs_diff, Some(-20));
        assert_eq!(digest.lane_checkpoints[1].gold_diff, Some(-1400));
        assert_eq!(digest.death_ledger.len(), 1);
        assert_eq!(digest.death_ledger[0].time_label, "13:00");
        assert_eq!(digest.death_ledger[0].zone, "小龙河道");
        assert!(digest.death_ledger[0].isolated);
        assert!(
            digest.death_ledger[0]
                .objective_lost_after
                .as_deref()
                .unwrap_or("")
                .contains("元素小龙")
        );
        assert_eq!(digest.objectives.enemy_dragons, 1);
        assert!(
            digest
                .improvement_points
                .iter()
                .any(|p| p.title.contains("元素小龙"))
        );
    }

    #[test]
    fn works_without_timeline_gracefully() {
        let game = json!({
            "gameMode": "ARAM",
            "gameDuration": 1100,
            "participants": [{
                "participantId": 1,
                "puuid": "self-puuid",
                "teamId": 100,
                "championId": 81,
                "stats": { "win": true, "kills": 12, "deaths": 3, "assists": 15, "goldEarned": 14500, "totalDamageDealtToChampions": 32000 }
            }]
        });
        let digest =
            extract_match_review_digest("888", &game, None, Some("self-puuid"), None).unwrap();
        assert!(!digest.timeline_available);
        assert!(digest.lane_checkpoints.is_empty());
        assert!(digest.summary_headline.contains("胜利"));
    }
}
