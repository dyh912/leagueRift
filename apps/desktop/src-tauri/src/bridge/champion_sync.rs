// 仅本地执行的选人同步逻辑，绝不仅凭 PATCH 响应推断成功。
static CHAMPION_SYNC_LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuChampionSyncContext {
    lobby_name: String,
    game_id: Option<String>,
    session_id: Option<i64>,
    local_cell_id: i64,
    side: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuChampionSyncState {
    context: LcuChampionSyncContext,
    champion_id: Option<i64>,
    locked: bool,
    can_pick: bool,
}

fn champion_sync_error(message: &str) -> BridgeError {
    BridgeError::LeagueClientRequest(message.to_owned())
}

fn positive_game_id(value: &Value) -> Option<String> {
    value
        .as_i64()
        .filter(|id| *id > 0)
        .map(|id| id.to_string())
        .or_else(|| {
            value
                .as_str()
                .filter(|s| s.parse::<u64>().is_ok_and(|id| id > 0))
                .map(str::to_owned)
        })
}

fn sync_actions(session: &Value) -> impl Iterator<Item = &Value> {
    session["actions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten()
}

fn local_sync_action(session: &Value, cell: i64) -> Option<&Value> {
    sync_actions(session).find(|a| {
        a["actorCellId"].as_i64() == Some(cell)
            && a["type"].as_str() == Some("pick")
            && a["completed"].as_bool() == Some(false)
            && a["isInProgress"].as_bool() == Some(true)
    })
}

fn champion_sync_state(
    session: &Value,
    flow: &Value,
    lobby: &Value,
) -> Result<LcuChampionSyncState, BridgeError> {
    if flow["phase"].as_str() != Some("ChampSelect")
        || flow["gameData"]["isCustomGame"].as_bool() != Some(true)
    {
        return Err(champion_sync_error("请先进入自定义房间的英雄选择阶段"));
    }
    let data = &flow["gameData"];
    if positive_game_id(&data["gameId"])
        .zip(positive_game_id(&session["gameId"]))
        .is_some_and(|(flow_id, session_id)| flow_id != session_id)
    {
        return Err(champion_sync_error("客户端选人会话正在切换，请重新连接"));
    }
    let config = &lobby["gameConfig"];
    let flow_name = data["gameName"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            data["customLobbyName"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
        });
    let lobby_name = if config["isCustom"].as_bool() == Some(true) {
        config["customLobbyName"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
    } else {
        None
    };
    if flow_name.zip(lobby_name).is_some_and(|(a, b)| a != b) {
        return Err(champion_sync_error("客户端房间正在切换，请重新连接"));
    }
    let name = flow_name
        .or(lobby_name)
        .ok_or_else(|| champion_sync_error("无法核验当前自定义房间名称"))?;
    let cell = session["localPlayerCellId"]
        .as_i64()
        .filter(|id| *id >= 0)
        .ok_or_else(|| champion_sync_error("当前客户端没有本机选人操作位"))?;
    let member = session["myTeam"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|m| m["cellId"].as_i64() == Some(cell))
        .ok_or_else(|| champion_sync_error("未找到本机玩家，观战位不能同步英雄"))?;
    let contains = |team: &Value| {
        team.as_array().into_iter().flatten().any(|p| {
            member["puuid"]
                .as_str()
                .filter(|s| !s.is_empty())
                .is_some_and(|id| p["puuid"].as_str() == Some(id))
                || member["summonerId"]
                    .as_i64()
                    .filter(|id| *id > 0)
                    .is_some_and(|id| p["summonerId"].as_i64() == Some(id))
        })
    };
    let side = match member["teamId"].as_i64() {
        Some(100) => "BLUE",
        Some(200) => "RED",
        _ => match (contains(&data["teamOne"]), contains(&data["teamTwo"])) {
            (true, false) => "BLUE",
            (false, true) => "RED",
            _ => return Err(champion_sync_error("无法核验本机玩家的蓝红方，请重新同步")),
        },
    };
    let completed = sync_actions(session).find(|a| {
        a["actorCellId"].as_i64() == Some(cell)
            && a["type"].as_str() == Some("pick")
            && a["completed"].as_bool() == Some(true)
    });
    let action = completed.or_else(|| local_sync_action(session, cell));
    let action_champion = action
        .and_then(|a| a["championId"].as_i64())
        .filter(|id| *id > 0);
    let member_champion = member["championId"].as_i64().filter(|id| *id > 0);
    // 英雄交换完成后，已完成的动作记录中可能仍保留旧英雄。
    let champion_id = if completed.is_some() {
        member_champion.or(action_champion)
    } else {
        action_champion.or(member_champion)
    };
    Ok(LcuChampionSyncState {
        context: LcuChampionSyncContext {
            lobby_name: name.to_owned(),
            game_id: positive_game_id(&data["gameId"]),
            session_id: session["id"].as_i64(),
            local_cell_id: cell,
            side: side.to_owned(),
        },
        champion_id,
        locked: completed.is_some(),
        can_pick: completed.is_none() && local_sync_action(session, cell).is_some(),
    })
}

async fn read_champion_sync_state(
    client: &Client,
    connection: &LcuConnection,
) -> Result<(LcuChampionSyncState, Value), BridgeError> {
    let flow = tournament_lcu_get(client, connection, "/lol-gameflow/v1/session").await?;
    let lobby = optional_tournament_lobby(client, connection)
        .await?
        .unwrap_or(Value::Null);
    let session = tournament_lcu_get(client, connection, "/lol-champ-select/v1/session").await?;
    Ok((champion_sync_state(&session, &flow, &lobby)?, session))
}

#[tauri::command]
pub async fn lcu_get_champion_sync_state() -> Result<LcuChampionSyncState, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let (state, _) = read_champion_sync_state(&lcu_client()?, &connection).await?;
    Ok(state)
}

fn champion_sync_result(
    request: &LcuChampionSyncRequest,
    state: &'static str,
    observed: Option<i64>,
    action_id: Option<i64>,
    message: &str,
) -> LcuChampionSyncResult {
    LcuChampionSyncResult {
        state,
        requested_champion_id: request.champion_id,
        observed_champion_id: observed,
        action_id,
        message: message.to_owned(),
    }
}

fn validate_champion_sync_request(
    request: &LcuChampionSyncRequest,
    state: &LcuChampionSyncState,
) -> Result<(), BridgeError> {
    if request.champion_id <= 0
        || request
            .forbidden_champion_ids
            .contains(&request.champion_id)
    {
        return Err(champion_sync_error("该英雄无效或已被 BP 禁用"));
    }
    if request.context.as_ref() != Some(&state.context) {
        return Err(champion_sync_error(
            "客户端房间、队伍或选人会话已变化，请重新连接后同步",
        ));
    }
    if state.locked && state.champion_id != Some(request.champion_id) {
        return Err(champion_sync_error("客户端已锁定其他英雄，不能覆盖"));
    }
    if !state.locked && !state.can_pick {
        return Err(champion_sync_error(
            "尚未轮到本机玩家选择英雄，请等待 Pick 回合",
        ));
    }
    Ok(())
}

fn verified_champion_sync_result(
    request: &LcuChampionSyncRequest,
    state: &LcuChampionSyncState,
    action_id: Option<i64>,
) -> LcuChampionSyncResult {
    if request.context.as_ref() != Some(&state.context) {
        return champion_sync_result(
            request,
            "UNAVAILABLE",
            state.champion_id,
            action_id,
            "选人会话已变化，无法确认同步结果，请重新连接",
        );
    }
    if state.champion_id != Some(request.champion_id) {
        return champion_sync_result(
            request,
            "MISMATCH",
            state.champion_id,
            action_id,
            "客户端实际英雄与 BP 选择不一致，请重新检查",
        );
    }
    if request.lock && !state.locked {
        return champion_sync_result(
            request,
            "PENDING",
            state.champion_id,
            action_id,
            "英雄已同步，客户端尚未确认锁定，请刷新确认",
        );
    }
    champion_sync_result(
        request,
        "MATCH",
        state.champion_id,
        action_id,
        if state.locked {
            "客户端已确认锁定该英雄"
        } else {
            "英雄已同步到客户端，尚未锁定"
        },
    )
}

#[tauri::command]
pub async fn lcu_sync_champion_pick(
    request: LcuChampionSyncRequest,
) -> Result<LcuChampionSyncResult, BridgeError> {
    let _guard = CHAMPION_SYNC_LOCK
        .get_or_init(|| tokio::sync::Mutex::new(()))
        .lock()
        .await;
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let (state, _) = read_champion_sync_state(&client, &connection).await?;
    validate_champion_sync_request(&request, &state)?;
    if state.locked {
        return Ok(verified_champion_sync_result(&request, &state, None));
    }
    // 在元数据请求之后、唯一一次写入之前重新读取状态，绝不写入排队的过期动作。
    let (state, session) = read_champion_sync_state(&client, &connection).await?;
    validate_champion_sync_request(&request, &state)?;
    if state.locked {
        return Ok(verified_champion_sync_result(&request, &state, None));
    }
    let current = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    if current.port != connection.port || current.token != connection.token {
        return Err(champion_sync_error("客户端连接已切换，请重新连接"));
    }
    let action_id = local_sync_action(&session, state.context.local_cell_id)
        .and_then(|a| a["id"].as_i64())
        .filter(|id| *id >= 0)
        .ok_or_else(|| champion_sync_error("当前没有可写入的 Pick 操作"))?;
    let body = serde_json::json!({ "championId": request.champion_id, "completed": request.lock, "type": "pick" });
    tournament_lcu_patch(
        &client,
        &connection,
        &format!("/lol-champ-select/v1/session/actions/{action_id}"),
        &body,
    )
    .await?;
    match read_champion_sync_state(&client, &connection).await {
        Ok((state, _)) => Ok(verified_champion_sync_result(
            &request,
            &state,
            Some(action_id),
        )),
        Err(_) => Ok(champion_sync_result(
            &request,
            "PENDING",
            None,
            Some(action_id),
            "已发送同步请求，暂时无法回读客户端结果，请刷新确认",
        )),
    }
}

include!("champion_sync_tests.rs");
