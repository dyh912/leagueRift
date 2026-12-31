use super::*;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SearchFriend {
    id: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    availability: String,
    game_status: String,
    can_spectate: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchFriends {
    platform_id: Option<String>,
    region: Option<String>,
    entries: Vec<SearchFriend>,
}

fn friend_puuid(friend: &Value) -> Option<&str> {
    friend
        .get("puuid")
        .and_then(Value::as_str)
        .filter(|value| is_player_search_puuid(value))
        .or_else(|| {
            friend
                .pointer("/lol/puuid")
                .and_then(Value::as_str)
                .filter(|value| is_player_search_puuid(value))
        })
}

fn friend_spectator_key(friend: &Value) -> Option<&str> {
    let in_game = friend
        .pointer("/lol/gameStatus")
        .and_then(Value::as_str)
        .is_some_and(|status| status.eq_ignore_ascii_case("ingame"));
    let busy = friend
        .get("availability")
        .and_then(Value::as_str)
        .is_some_and(|availability| availability.eq_ignore_ascii_case("dnd"));
    if !in_game || !busy {
        return None;
    }
    friend
        .pointer("/lol/spectatorKey")
        .and_then(Value::as_str)
        .filter(|key| !key.trim().is_empty())
}

#[tauri::command]
pub async fn get_player_search_friends() -> Result<SearchFriends, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let friends: Vec<Value> = lcu_get(&client, &connection, "/lol-chat/v1/friends").await?;
    let platform_id = current_connection_platform(&connection);
    let region = platform_id
        .as_deref()
        .map(platform_display_name)
        .or(connection.region);
    let entries = friends
        .iter()
        .filter_map(|friend| {
            let profile = normalize_friend_profile(friend)?;
            Some(SearchFriend {
                id: friend_puuid(friend)?.to_owned(),
                game_name: profile.game_name,
                tag_line: profile.tag_line,
                profile_icon_id: profile.profile_icon_id,
                availability: profile.availability,
                game_status: string_field(friend, "gameStatus")
                    .or_else(|| {
                        friend
                            .get("lol")
                            .and_then(|lol| string_field(lol, "gameStatus"))
                    })
                    .unwrap_or_default(),
                can_spectate: friend_spectator_key(friend).is_some(),
            })
        })
        .collect();
    Ok(SearchFriends {
        platform_id,
        region,
        entries,
    })
}

#[tauri::command]
pub async fn launch_search_friend_spectate(
    puuid: String,
    platform_id: Option<String>,
) -> Result<(), BridgeError> {
    if !is_player_search_puuid(&puuid) {
        return Err(search_error("无效的好友标识"));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    if let Some(requested) = platform_id.as_deref() {
        if Some(normalize_supported_platform_id(requested)?)
            != current_connection_platform(&connection)
        {
            return Err(search_error("客户端已切换区服，请刷新好友列表"));
        }
    }
    let client = lcu_client()?;
    let friends: Vec<Value> = lcu_get(&client, &connection, "/lol-chat/v1/friends").await?;
    let key = friends
        .iter()
        .find(|friend| friend_puuid(friend).is_some_and(|id| id.eq_ignore_ascii_case(&puuid)))
        .and_then(friend_spectator_key)
        .ok_or_else(|| search_error("好友当前没有可观战的对局"))?;
    let response = client
        .post(format!(
            "{}://127.0.0.1:{}/lol-spectator/v1/spectate/launch",
            connection.protocol, connection.port
        ))
        .basic_auth("riot", Some(&connection.token))
        .json(&serde_json::json!({ "puuid": puuid, "spectatorKey": key }))
        .send()
        .await
        .map_err(|_| search_error("本机客户端未响应观战请求"))?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(search_error(format!(
            "客户端暂不允许观战（HTTP {}）",
            response.status().as_u16()
        )))
    }
}
