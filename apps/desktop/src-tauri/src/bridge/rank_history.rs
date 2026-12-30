const WEGAME_BATTLE_REPORT_URL: &str =
    "https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/GetBattleReport";
const WEGAME_RANK_SEASONS_URL: &str = "https://jsonschema.qpic.cn/e0d70bd0253f24f040e53b0f9d4ccdb1/434b688694890354f30f3c628df54c15/lolSeason";

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
struct HistoricalRankEntry {
    season_id: String,
    queue_type: &'static str,
    tier: Option<&'static str>,
    division: Option<&'static str>,
    league_points: Option<i64>,
    games: Option<i64>,
    wins: Option<i64>,
    losses: Option<i64>,
    status: &'static str,
    source: &'static str,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WeGameRankSeasonConfig {
    season_name_list: Vec<WeGameRankSeasonName>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct WeGameRankSeasonName {
    sid: i64,
    solo_name: String,
    flex_name: Option<String>,
}

#[tauri::command]
pub async fn get_rank_history_snapshot(
    state: tauri::State<'_, WeGameSessionState>,
) -> Result<RankHistorySnapshot, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let summoner: LcuSummoner =
        lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let ranked = fetch_ranked(&client, &connection, &summoner.puuid).await?;
    let platform_id = connection
        .rso_platform_id
        .as_deref()
        .or(connection.region.as_deref())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_ascii_uppercase)
        .ok_or_else(|| BridgeError::LeagueClientRequest("PLAYER_PLATFORM_UNKNOWN".to_owned()))?;
    let history =
        fetch_wegame_rank_history(&summoner, &platform_id, state.snapshot().as_ref()).await;
    let (historical, history_error) = match history {
        Ok(records) => (records, None),
        Err(error) => {
            eprintln!("[rank-history] stage=historical platform={platform_id} error={error}");
            (Vec::new(), Some(error))
        }
    };
    Ok(RankHistorySnapshot {
        platform_id,
        puuid: summoner.puuid,
        ranked,
        historical,
        history_error,
        collected_at: now_iso8601(),
    })
}

async fn wegame_rank_request(
    url: &str,
    body: &Value,
    session: &WeGameSessionSnapshot,
) -> Result<Value, &'static str> {
    let request = apply_wegame_common_headers(http_clients().external.post(url));
    let response = apply_wegame_session_headers(request, Some(session))
        .json(body)
        .send()
        .await
        .map_err(|_| "RANK_HISTORY_REQUEST_FAILED")?;
    let status = response.status().as_u16();
    let stage = if url == WEGAME_SEARCH_PLAYER_URL {
        "search"
    } else if url == WEGAME_SUMMONER_INFO_URL {
        "identity"
    } else {
        "history"
    };
    eprintln!("[rank-history] stage={stage} httpStatus={status}");
    if status == 401 || status == 403 {
        return Err("WEGAME_AUTH_REQUIRED");
    }
    if status == 429 {
        return Err("RANK_HISTORY_RATE_LIMITED");
    }
    if !(200..300).contains(&status) {
        return Err("RANK_HISTORY_HTTP_FAILED");
    }
    let value: Value = response
        .json()
        .await
        .map_err(|_| "RANK_HISTORY_INVALID_JSON")?;
    let code = value
        .get("result")
        .and_then(|v| v.get("error_code"))
        .and_then(Value::as_i64)
        .ok_or("RANK_HISTORY_SCHEMA_CHANGED")?;
    if code != 0 {
        eprintln!("[rank-history] stage={stage} businessCode={code}");
        return Err(match code {
            8000009 | 8000021 => "RANK_HISTORY_PRIVATE",
            8000022 => "WEGAME_VERIFICATION_REQUIRED",
            _ => "RANK_HISTORY_UPSTREAM_ERROR",
        });
    }
    Ok(value)
}

async fn fetch_wegame_rank_history(
    summoner: &LcuSummoner,
    platform_id: &str,
    session: Option<&WeGameSessionSnapshot>,
) -> Result<Vec<HistoricalRankEntry>, &'static str> {
    let session = session.ok_or("WEGAME_AUTH_REQUIRED")?;
    let area =
        wegame_area_id(Some(platform_id), None).ok_or("RANK_HISTORY_PLATFORM_UNSUPPORTED")?;
    let name = if summoner.game_name.is_empty() {
        &summoner.display_name
    } else {
        &summoner.game_name
    };
    let tag = summoner
        .tag_line
        .as_deref()
        .filter(|tag| !tag.is_empty())
        .ok_or("RANK_HISTORY_IDENTITY_UNKNOWN")?;
    let query = format!("{name}#{tag}");
    let search = wegame_rank_request(
        WEGAME_SEARCH_PLAYER_URL,
        &serde_json::json!({"nickname":query,"tag":0,"page_size":10,"from_src":"lol_helper"}),
        session,
    )
    .await?;
    let players = search
        .get("players")
        .and_then(Value::as_array)
        .ok_or("RANK_HISTORY_PLAYER_NOT_FOUND")?;
    for player in players {
        if player.get("area").and_then(Value::as_i64) != Some(area) {
            continue;
        }
        let Some(id) = player
            .get("openid")
            .and_then(Value::as_str)
            .filter(|id| !id.is_empty())
        else {
            continue;
        };
        let mut body =
            serde_json::json!({"account_type":2,"id":id,"area":area,"from_src":"lol_helper"});
        let info = wegame_rank_request(WEGAME_SUMMONER_INFO_URL, &body, session).await?;
        // 在请求大区内解析并校验完整 Riot ID 后，再使用其 OpenID。
        if !wegame_name_matches(
            info.get("summoner")
                .and_then(|v| v.get("name"))
                .and_then(Value::as_str),
            name,
            Some(tag),
        ) {
            continue;
        }
        body["sids"] = serde_json::json!([255]);
        let history = wegame_rank_request(WEGAME_BATTLE_REPORT_URL, &body, session).await?;
        let config: WeGameRankSeasonConfig = http_clients()
            .external
            .get(WEGAME_RANK_SEASONS_URL)
            .send()
            .await
            .map_err(|_| "RANK_SEASONS_UNAVAILABLE")?
            .error_for_status()
            .map_err(|_| "RANK_SEASONS_UNAVAILABLE")?
            .json()
            .await
            .map_err(|_| "RANK_SEASONS_INVALID_JSON")?;
        let records = normalize_wegame_rank_history(&history, &config)?;
        eprintln!("[rank-history] stage=historical-values platform={platform_id} seasonCount={} recordCount={}",
            history.get("season_list").and_then(Value::as_array).map_or(0, Vec::len), records.len());
        return Ok(records);
    }
    Err("RANK_HISTORY_PLAYER_NOT_FOUND")
}

fn wegame_rank_season_key(name: &str) -> Option<String> {
    if name.contains("季前赛") {
        return None;
    }
    let suffix = name.strip_prefix('S')?;
    let number = suffix
        .chars()
        .take_while(char::is_ascii_digit)
        .collect::<String>()
        .parse::<u32>()
        .ok()?;
    if (3..=12).contains(&number) {
        return Some(format!("legacy-s{number}"));
    }
    let split = if name.contains("第一赛段") {
        1
    } else if name.contains("第二赛段") {
        2
    } else if name.contains("第三赛段") {
        3
    } else {
        return None;
    };
    match number {
        13 | 14 => Some(format!("s{number}-split-{split}")),
        15.. => Some(format!("{}-season-{split}", 2010 + number)),
        _ => None,
    }
}

fn wegame_rank_tier(tier: i64) -> Option<&'static str> {
    match tier {
        0 => Some("CHALLENGER"),
        1 => Some("DIAMOND"),
        2 => Some("PLATINUM"),
        3 => Some("GOLD"),
        4 => Some("SILVER"),
        5 => Some("BRONZE"),
        6 => Some("MASTER"),
        7 => Some("GRANDMASTER"),
        8 => Some("IRON"),
        9 => Some("EMERALD"),
        255 => Some("UNRANKED"),
        _ => None,
    }
}

fn normalize_wegame_rank_history(
    history: &Value,
    config: &WeGameRankSeasonConfig,
) -> Result<Vec<HistoricalRankEntry>, &'static str> {
    let seasons = history
        .get("season_list")
        .and_then(Value::as_array)
        .ok_or("RANK_HISTORY_MISSING_SEASONS")?;
    if config.season_name_list.is_empty() {
        return Err("RANK_SEASONS_INVALID_JSON");
    }
    let mut records = Vec::new();
    let mut invalid_values = 0;
    for season in seasons {
        let Some(sid) = season.get("sid").and_then(Value::as_i64) else {
            continue;
        };
        let Some(label) = config
            .season_name_list
            .iter()
            .find(|label| label.sid == sid)
        else {
            continue;
        };
        for (queue_type, prefix, name) in [
            ("RANKED_SOLO_5x5", "", Some(label.solo_name.as_str())),
            ("RANKED_FLEX_SR", "team_", label.flex_name.as_deref()),
        ] {
            let Some(season_id) = name.and_then(wegame_rank_season_key) else {
                continue;
            };
            let count = |field: &str| {
                season
                    .get(format!("{prefix}{field}"))
                    .and_then(Value::as_i64)
                    .filter(|n| *n >= 0)
            };
            let Some(tier) = count("tier").and_then(wegame_rank_tier) else {
                invalid_values += 1;
                continue;
            };
            let division = if matches!(tier, "CHALLENGER" | "GRANDMASTER" | "MASTER" | "UNRANKED") {
                None
            } else {
                match count("queue") {
                    Some(0) => Some("I"),
                    Some(1) => Some("II"),
                    Some(2) => Some("III"),
                    Some(3) => Some("IV"),
                    Some(4) => Some("V"),
                    _ => {
                        invalid_values += 1;
                        continue;
                    }
                }
            };
            records.push(HistoricalRankEntry {
                season_id,
                queue_type,
                tier: (tier != "UNRANKED").then_some(tier),
                division,
                league_points: (tier != "UNRANKED").then(|| count("win_point")).flatten(),
                games: count("total"),
                wins: count("wins"),
                losses: count("losses"),
                status: if tier == "UNRANKED" {
                    "unranked"
                } else {
                    "available"
                },
                source: "wegame",
            });
        }
    }
    if invalid_values > 0 {
        eprintln!("[rank-history] stage=parse-values invalidRecordCount={invalid_values} parsedRecordCount={}", records.len());
        if records.is_empty() {
            return Err("RANK_HISTORY_VALUE_INVALID");
        }
    }
    Ok(records)
}

#[cfg(test)]
mod rank_history_tests {
    use super::*;

    #[test]
    fn maps_official_season_labels_without_conflating_preseason_or_sgp_ids() {
        assert_eq!(
            wegame_rank_season_key("S12单双排").as_deref(),
            Some("legacy-s12")
        );
        assert_eq!(
            wegame_rank_season_key("S13第二赛段单双排").as_deref(),
            Some("s13-split-2")
        );
        assert_eq!(
            wegame_rank_season_key("S14第三赛段灵活排位").as_deref(),
            Some("s14-split-3")
        );
        assert_eq!(
            wegame_rank_season_key("S16第一赛段单双排").as_deref(),
            Some("2026-season-1")
        );
        assert_eq!(wegame_rank_season_key("S12季前赛单双排"), None);
        assert_eq!(wegame_rank_season_key("S16单双排"), None);
    }

    #[test]
    fn normalizes_old_and_split_records_and_keeps_solo_and_flex_independent() {
        let config: WeGameRankSeasonConfig =
            serde_json::from_value(serde_json::json!({"seasonNameList":[
                {"sid":4,"soloName":"S6排位赛"},
                {"sid":15,"soloName":"S12单双排","flexName":"S12灵活排位"},
                {"sid":25,"soloName":"S16第一赛段单双排","flexName":"S16第一赛段灵活排位"}
            ]}))
            .unwrap();
        let history = serde_json::json!({"season_list":[
            {"sid":4,"tier":3,"queue":4,"total":20,"team_tier":0},
            {"sid":15,"tier":1,"queue":2,"total":90,"win_point":42,"team_tier":255,"team_total":0},
            {"sid":25,"tier":7,"queue":0,"total":100,"team_tier":9,"team_queue":1,"team_total":40},
            {"sid":999,"tier":0,"queue":0}
        ]});
        let records = normalize_wegame_rank_history(&history, &config).unwrap();
        assert_eq!(records.len(), 5);
        assert_eq!(records[0].season_id, "legacy-s6");
        assert_eq!(records[0].division, Some("V"));
        assert_eq!(records[1].tier, Some("DIAMOND"));
        assert_eq!(records[1].league_points, Some(42));
        assert_eq!(records[2].status, "unranked");
        assert_eq!(records[2].tier, None);
        assert_eq!(records[3].season_id, "2026-season-1");
        assert_eq!(records[3].tier, Some("GRANDMASTER"));
        assert_eq!(records[3].division, None);
        assert_eq!(records[4].tier, Some("EMERALD"));
    }

    #[test]
    fn missing_seasons_are_not_successful_empty_history() {
        let config = WeGameRankSeasonConfig {
            season_name_list: vec![],
        };
        assert_eq!(
            normalize_wegame_rank_history(&Value::Null, &config).unwrap_err(),
            "RANK_HISTORY_MISSING_SEASONS"
        );
    }
}
