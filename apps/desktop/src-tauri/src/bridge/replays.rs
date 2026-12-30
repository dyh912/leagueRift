// 仅本地运行的回放适配器，所有鉴权、发现与 HTTP 请求均复用现有 LCU 桥接层。
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayMetadata {
    game_id: String,
    state: &'static str,
    download_progress: Option<f64>,
    reason: Option<String>,
    raw_state: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayConfiguration {
    game_version: Option<String>,
    is_replays_enabled: bool,
    is_playing_game: Option<bool>,
    is_playing_replay: Option<bool>,
    is_replays_for_match_history_enabled: Option<bool>,
    platform_id: Option<String>,
    reason: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayMatchRequest {
    game_id: String,
    platform_id: Option<String>,
    game_version: String,
    game_type: String,
    queue_id: i64,
    game_end: i64,
}

fn replay_result(game_id: &str, state: &'static str, reason: Option<String>) -> ReplayMetadata {
    ReplayMetadata {
        game_id: game_id.to_owned(),
        state,
        reason,
        raw_state: None,
        download_progress: None,
    }
}

fn replay_error(game_id: &str, error: BridgeError) -> ReplayMetadata {
    let reason = error.to_string();
    let unsupported = matches!(error, BridgeError::LeagueClientUnavailable)
        || ["HTTP 404", "HTTP 405", "HTTP 501"]
            .iter()
            .any(|code| reason.contains(code));
    replay_result(
        game_id,
        if unsupported { "unavailable" } else { "error" },
        Some(reason),
    )
}

fn replay_metadata(game_id: &str, value: &Value) -> ReplayMetadata {
    let raw_state = string_field(value, "state").unwrap_or_default();
    let state = match raw_state.as_str() {
        "checking" => "checking",
        "download" => "download",
        "downloading" => "downloading",
        "watch" => "watch",
        "incompatible" => "incompatible",
        "unavailable" => "unavailable",
        "error" => "error",
        _ => "error",
    };
    // 仅透传客户端明确命名的百分比字段，不做字节/区间/单位猜测。
    let download_progress = value
        .get("downloadProgress")
        .and_then(Value::as_f64)
        .filter(|number| number.is_finite() && (0.0..=100.0).contains(number));
    ReplayMetadata {
        game_id: game_id.to_owned(),
        state,
        download_progress,
        reason: string_field(value, "reason").or_else(|| {
            if state == "error" && raw_state != "error" {
                Some(format!("未知客户端回放状态：{raw_state}"))
            } else {
                None
            }
        }),
        raw_state: Some(raw_state),
    }
}

fn replay_platform_matches(requested: Option<&str>, current: Option<&str>) -> bool {
    match (requested, current) {
        (Some(requested), Some(current)) if !requested.trim().is_empty() => {
            requested.eq_ignore_ascii_case(current)
        }
        _ => false,
    }
}

fn replay_game_id_valid(game_id: &str) -> bool {
    !game_id.is_empty()
        && game_id.len() <= 20
        && game_id.bytes().all(|byte| byte.is_ascii_digit())
        && game_id.parse::<u64>().is_ok_and(|id| id > 0)
}

fn replay_connection(
    game_id: &str,
    platform_id: Option<&str>,
) -> Result<(Client, LcuConnection), ReplayMetadata> {
    if !replay_game_id_valid(game_id) {
        return Err(replay_result(
            game_id,
            "unavailable",
            Some("无效的对局 ID".to_owned()),
        ));
    }
    let connection = find_lcu_connection().ok_or_else(|| {
        replay_result(
            game_id,
            "unavailable",
            Some("英雄联盟客户端未连接".to_owned()),
        )
    })?;
    let current = current_connection_platform(&connection);
    if !replay_platform_matches(platform_id, current.as_deref()) {
        return Err(replay_result(
            game_id,
            "unavailable",
            Some(
                if platform_id.is_some() && current.is_some() {
                    "跨区对局无法由当前客户端下载回放"
                } else {
                    "无法确认此对局所属客户端大区"
                }
                .to_owned(),
            ),
        ));
    }
    let client = lcu_client().map_err(|error| replay_error(game_id, error))?;
    Ok((client, connection))
}

async fn replay_configuration_for(
    client: &Client,
    connection: &LcuConnection,
) -> Result<ReplayConfiguration, BridgeError> {
    let value: Value = lcu_get(client, connection, "/lol-replays/v1/configuration").await?;
    Ok(ReplayConfiguration {
        game_version: string_field(&value, "gameVersion"),
        is_replays_enabled: value.get("isReplaysEnabled").and_then(Value::as_bool) == Some(true),
        is_playing_game: value.get("isPlayingGame").and_then(Value::as_bool),
        is_playing_replay: value.get("isPlayingReplay").and_then(Value::as_bool),
        is_replays_for_match_history_enabled: value
            .get("isReplaysForMatchHistoryEnabled")
            .and_then(Value::as_bool),
        platform_id: current_connection_platform(connection),
        reason: None,
    })
}

#[tauri::command]
pub async fn get_replay_configuration() -> Result<ReplayConfiguration, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    replay_configuration_for(&lcu_client()?, &connection).await
}

async fn replay_read(client: &Client, connection: &LcuConnection, game_id: &str) -> ReplayMetadata {
    match lcu_get::<Value>(
        client,
        connection,
        &format!("/lol-replays/v1/metadata/{game_id}"),
    )
    .await
    {
        Ok(value) => replay_metadata(game_id, &value),
        Err(error) => replay_error(game_id, error),
    }
}

#[tauri::command]
pub async fn get_replay_metadata(game_id: String, platform_id: Option<String>) -> ReplayMetadata {
    match replay_connection(&game_id, platform_id.as_deref()) {
        Ok((client, connection)) => replay_read(&client, &connection, &game_id).await,
        Err(result) => result,
    }
}

#[tauri::command]
pub async fn create_replay_metadata(request: ReplayMatchRequest) -> ReplayMetadata {
    let (client, connection) =
        match replay_connection(&request.game_id, request.platform_id.as_deref()) {
            Ok(context) => context,
            Err(result) => return result,
        };
    match replay_configuration_for(&client, &connection).await {
        Ok(config)
            if config.is_replays_enabled
                && config.is_replays_for_match_history_enabled != Some(false) => {}
        Ok(_) => return replay_result(&request.game_id, "unavailable", None),
        Err(error) => return replay_error(&request.game_id, error),
    }
    let body = serde_json::json!({ "gameVersion": request.game_version, "gameType": request.game_type, "queueId": request.queue_id, "gameEnd": request.game_end });
    // 下方公共 POST 辅助函数支持 204/空响应，这是 LCU 操作接口的常见返回。
    match tournament_lcu_post(
        &client,
        &connection,
        &format!("/lol-replays/v2/metadata/{}/create", request.game_id),
        &body,
    )
    .await
    {
        Ok(_) => replay_read(&client, &connection, &request.game_id).await,
        Err(error) => replay_error(&request.game_id, error),
    }
}

static REPLAY_ACTION_LOCK: OnceLock<tokio::sync::Mutex<HashMap<String, Instant>>> = OnceLock::new();

async fn replay_action(game_id: &str, platform_id: Option<&str>, watch: bool) -> ReplayMetadata {
    // 串行执行操作与状态复检，包括来自多个详情面板的并发点击。
    let mut accepted = REPLAY_ACTION_LOCK
        .get_or_init(|| tokio::sync::Mutex::new(HashMap::new()))
        .lock()
        .await;
    let (client, connection) = match replay_connection(game_id, platform_id) {
        Ok(context) => context,
        Err(result) => return result,
    };
    match replay_configuration_for(&client, &connection).await {
        Ok(config)
            if config.is_replays_enabled
                && config.is_replays_for_match_history_enabled != Some(false)
                && (!watch
                    || (config.is_playing_game != Some(true)
                        && config.is_playing_replay != Some(true))) => {}
        Ok(_) => {
            return replay_result(
                game_id,
                "unavailable",
                Some("客户端当前不能执行回放操作".to_owned()),
            )
        }
        Err(error) => return replay_error(game_id, error),
    }
    let metadata = replay_read(&client, &connection, game_id).await;
    if metadata.state != if watch { "watch" } else { "download" } {
        return metadata;
    }
    let action_key = format!("{}:{game_id}:{watch}", connection_identity(&connection));
    accepted.retain(|_, time| time.elapsed() < Duration::from_secs(5));
    if accepted.contains_key(&action_key) {
        return metadata;
    }
    let action = if watch { "watch" } else { "download" };
    let body = serde_json::json!({ "componentType": "replay-button_match-history" });
    match tournament_lcu_post(
        &client,
        &connection,
        &format!("/lol-replays/v1/rofls/{game_id}/{action}"),
        &body,
    )
    .await
    {
        Ok(_) => {
            accepted.insert(action_key, Instant::now());
            replay_read(&client, &connection, game_id).await
        }
        Err(error) => replay_error(game_id, error),
    }
}

#[tauri::command]
pub async fn download_replay(game_id: String, platform_id: Option<String>) -> ReplayMetadata {
    replay_action(&game_id, platform_id.as_deref(), false).await
}
#[tauri::command]
pub async fn watch_replay(game_id: String, platform_id: Option<String>) -> ReplayMetadata {
    replay_action(&game_id, platform_id.as_deref(), true).await
}
#[tauri::command]
pub async fn get_replays_path() -> Result<Value, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    lcu_get(&lcu_client()?, &connection, "/lol-replays/v1/rofls/path").await
}

#[cfg(test)]
mod replay_tests {
    use super::*;
    #[test]
    fn preserves_states_and_only_real_progress() {
        for state in [
            "checking",
            "download",
            "downloading",
            "watch",
            "incompatible",
            "unavailable",
            "error",
        ] {
            let metadata = replay_metadata("123", &serde_json::json!({ "state": state }));
            assert_eq!(metadata.state, state);
            assert_eq!(metadata.download_progress, None);
        }
        assert_eq!(
            replay_metadata(
                "123",
                &serde_json::json!({"state":"downloading","downloadProgress":35})
            )
            .download_progress,
            Some(35.0)
        );
        assert_eq!(
            replay_metadata("123", &serde_json::json!({"state":"other"})).state,
            "error"
        );
    }
    #[test]
    fn rejects_cross_region_unknown_region_and_invalid_ids() {
        assert!(replay_platform_matches(Some("hn1"), Some("HN1")));
        assert!(!replay_platform_matches(Some("HN10"), Some("HN1")));
        assert!(!replay_platform_matches(None, Some("HN1")));
        assert!(!replay_game_id_valid("../123"));
        assert!(replay_game_id_valid("123456789"));
    }
}
