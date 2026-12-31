#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryEncounteredGamesRequest {
    self_puuid: String,
    target_puuid: String,
    #[serde(default = "default_encounter_page")]
    page: i64,
    #[serde(default = "default_encounter_page_size")]
    page_size: i64,
    queue_type: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterSummaryRequest {
    self_puuid: String,
    target_puuid: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounteredPlayerRequest {
    self_puuid: String,
    target_puuid: String,
    region: Option<String>,
    platform_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteEncounteredGameRequest {
    id: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordEncounteredGamesRequest {
    games: Vec<EncounterGameInput>,
}

#[tauri::command]
pub fn sync_encounter_gameflow(
    state: tauri::State<'_, EncounterDatabase>,
    request: EncounterGameflowInput,
) -> Result<EncounterSyncResult, String> {
    state.sync_gameflow(request)
}

#[tauri::command]
pub fn record_encountered_games(
    state: tauri::State<'_, EncounterDatabase>,
    request: RecordEncounteredGamesRequest,
) -> Result<i64, String> {
    for game in &request.games {
        if game.game_id.trim().is_empty()
            || game.self_puuid.trim().is_empty()
            || !valid_public_identifier(&game.self_puuid)
            || game.region.trim().is_empty()
            || game.platform_id.trim().is_empty()
            || game.participants.is_empty()
        {
            return Err("无效的共同对局历史记录".to_owned());
        }
    }
    state.record_match_encounters(&request.games)
}

#[tauri::command]
pub fn query_encountered_games(
    state: tauri::State<'_, EncounterDatabase>,
    request: QueryEncounteredGamesRequest,
) -> Result<EncounterPage, String> {
    validate_pair(&request.self_puuid, &request.target_puuid)?;
    state.query_games(
        &request.self_puuid,
        &request.target_puuid,
        request.page,
        request.page_size,
        request.queue_type.as_deref(),
    )
}

#[tauri::command]
pub fn get_encounter_summary(
    state: tauri::State<'_, EncounterDatabase>,
    request: EncounterSummaryRequest,
) -> Result<EncounterSummary, String> {
    validate_pair(&request.self_puuid, &request.target_puuid)?;
    state.summary(&request.self_puuid, &request.target_puuid)
}

#[tauri::command]
pub fn get_encountered_player(
    state: tauri::State<'_, EncounterDatabase>,
    request: EncounteredPlayerRequest,
) -> Result<Option<EncounteredPlayerRecord>, String> {
    validate_pair(&request.self_puuid, &request.target_puuid)?;
    state.get_encountered_player(
        &request.self_puuid,
        &request.target_puuid,
        request.region.as_deref(),
        request.platform_id.as_deref(),
    )
}

#[tauri::command]
pub fn delete_encountered_game(
    state: tauri::State<'_, EncounterDatabase>,
    request: DeleteEncounteredGameRequest,
) -> Result<bool, String> {
    state.delete_game(request.id)
}

#[tauri::command]
pub async fn backfill_encounters(
    state: tauri::State<'_, EncounterDatabase>,
) -> Result<EncounterBackfillResult, String> {
    let connection = find_lcu_connection().ok_or_else(|| "英雄联盟客户端未连接".to_owned())?;
    let client = lcu_client().map_err(|error| error.to_string())?;
    let summoner: LcuSummoner = lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner")
        .await
        .map_err(|error| error.to_string())?;
    let platform_id = current_connection_platform(&connection)
        .or_else(|| connection.rso_platform_id.clone())
        .unwrap_or_else(|| "unknown".to_owned());
    let region = connection
        .region
        .clone()
        .unwrap_or_else(|| platform_id.clone());
    let key = format!(
        "encounter_backfill_roster_v2:{}:{}:{}",
        summoner.puuid, region, platform_id
    );
    if state.backfill_completed(&key)? {
        return Ok(EncounterBackfillResult {
            status: "already-complete".to_owned(),
            inserted_count: 0,
        });
    }

    let matches =
        fetch_matches_range_for_platform(&client, &connection, &summoner.puuid, 0, 199, None, None)
            .await
            .map_err(|error| error.to_string())?;
    let inputs = stream::iter(matches.into_iter().filter_map(|match_item| {
        let game_id = match_item.game_id;
        let game_id_number = game_id.parse::<i64>().ok()?;
        let client = client.clone();
        let connection = connection.clone();
        let self_puuid = summoner.puuid.clone();
        let region = region.clone();
        let platform_id = platform_id.clone();
        Some(async move {
            // 优先使用已归一化的摘要阵容，避免为每一场历史战绩重复请求详情。
            let roster = match_item
                .ally_roster
                .iter()
                .chain(&match_item.enemy_roster);
            let participants: Vec<_> = roster
                .filter(|player| !player.puuid.is_empty())
                .map(|player| EncounterParticipantInput {
                    puuid: player.puuid.clone(),
                    team_id: player.team_identifier.clone().unwrap_or_default(),
                })
                .collect();
            if match_item.started_at > 0
                && participants.len() > 1
                && participants.len()
                    == match_item.ally_roster.len() + match_item.enemy_roster.len()
                && participants.iter().any(|player| player.puuid == self_puuid)
            {
                return Some(EncounterGameInput {
                    game_id,
                    self_puuid,
                    region,
                    platform_id,
                    queue_type: match_item.queue_name.or(Some(match_item.game_mode)),
                    encountered_at: match_item.started_at,
                    participants,
                });
            }
            let path = format!("/lol-match-history/v1/games/{game_id_number}");
            let game = lcu_get::<Value>(&client, &connection, &path).await.ok()?;
            let participants = encounter_participants_from_game(&game);
            participants
                .iter()
                .any(|participant| participant.puuid == self_puuid)
                .then_some(EncounterGameInput {
                    game_id: game_id_number.to_string(),
                    self_puuid,
                    region,
                    platform_id,
                    queue_type: queue_type_from_game(&game),
                    encountered_at: int_field(&game, "gameCreation").unwrap_or_else(now_millis),
                    participants,
                })
        })
    }))
    .buffer_unordered(6)
    .filter_map(|entry| async move { entry })
    .collect::<Vec<_>>()
    .await;
    let inserted_count = state.record_match_encounters(&inputs)?;
    if !inputs.is_empty() {
        state.mark_backfill_completed(&key)?;
    }
    Ok(EncounterBackfillResult {
        status: "completed".to_owned(),
        inserted_count,
    })
}

fn encounter_participants_from_game(game: &Value) -> Vec<EncounterParticipantInput> {
    let identities = game
        .get("participantIdentities")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|identity| {
                    Some((
                        int_field(identity, "participantId")?,
                        identity
                            .get("player")
                            .and_then(|player| non_empty_string_field(player, "puuid"))?,
                    ))
                })
                .collect::<HashMap<_, _>>()
        })
        .unwrap_or_default();
    let is_cherry =
        string_field(game, "gameMode").is_some_and(|mode| mode.eq_ignore_ascii_case("CHERRY"));
    game.get("participants")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|participant| {
                    let participant_id = int_field(participant, "participantId");
                    let puuid = non_empty_string_field(participant, "puuid")
                        .or_else(|| participant_id.and_then(|id| identities.get(&id).cloned()))?;
                    let stats = participant.get("stats").unwrap_or(participant);
                    let team_id = participant_team_identifier(participant, stats, is_cherry);
                    Some(EncounterParticipantInput { puuid, team_id })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn queue_type_from_game(game: &Value) -> Option<String> {
    string_field(game, "gameMode")
        .or_else(|| int_field(game, "queueId").map(|value| value.to_string()))
}

fn validate_pair(self_puuid: &str, target_puuid: &str) -> Result<(), String> {
    if self_puuid.is_empty() || target_puuid.is_empty() || self_puuid == target_puuid {
        return Err("无效的共同对局玩家标识".to_owned());
    }
    if !valid_public_identifier(self_puuid) || !valid_public_identifier(target_puuid) {
        return Err("无效的共同对局玩家标识".to_owned());
    }
    Ok(())
}

fn default_encounter_page() -> i64 {
    1
}

fn default_encounter_page_size() -> i64 {
    10
}

fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
