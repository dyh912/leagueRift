#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteLiveGameSnapshot {
    puuid: String,
    platform_id: String,
    state: &'static str,
    source: Option<&'static str>,
    game: Option<RemoteLiveGame>,
    spectate: SpectateAvailability,
    error_code: Option<&'static str>,
    checked_at: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteLiveGame {
    game_id: String,
    queue_id: Option<i64>,
    queue_name: Option<String>,
    map_id: Option<i64>,
    map_name: Option<String>,
    game_mode: Option<String>,
    game_type: Option<String>,
    game_start_time: Option<i64>,
    game_length_seconds: Option<i64>,
    blue_team: Vec<RemoteLiveGamePlayer>,
    red_team: Vec<RemoteLiveGamePlayer>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteLiveGamePlayer {
    puuid: String,
    game_name: Option<String>,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    champion_id: Option<i64>,
    spell_ids: Vec<i64>,
    perk_ids: Vec<i64>,
    team_id: i64,
    position: Option<String>,
    is_current_user: bool,
    is_friend: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectateAvailability {
    available: bool,
    reason: Option<&'static str>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpectateLaunchResult {
    success: bool,
    status: &'static str,
    message: Option<&'static str>,
}

#[derive(Clone)]
struct SpectatorLaunchContext {
    game_id: String,
    game_queue_type: Option<String>,
    spectator_key: Option<String>,
    observer_encryption_key: Option<String>,
    observer_server_ip: Option<String>,
    observer_server_port: Option<i64>,
}

#[derive(Clone)]
enum RemoteGameProbe {
    InGame(Value),
    NotInGame,
    Unauthorized,
    Forbidden,
    Unsupported,
    RateLimited,
    ServiceUnavailable,
}

struct RemoteLiveCacheEntry {
    snapshot: RemoteLiveGameSnapshot,
    expires_at: Instant,
}

struct RemoteLiveCache {
    entries: HashMap<String, RemoteLiveCacheEntry>,
}

static REMOTE_LIVE_CACHE: OnceLock<tokio::sync::Mutex<RemoteLiveCache>> = OnceLock::new();
static REMOTE_LIVE_IN_FLIGHT: OnceLock<tokio::sync::Mutex<HashSet<String>>> = OnceLock::new();

fn remote_live_cache() -> &'static tokio::sync::Mutex<RemoteLiveCache> {
    REMOTE_LIVE_CACHE.get_or_init(|| {
        tokio::sync::Mutex::new(RemoteLiveCache {
            entries: HashMap::new(),
        })
    })
}

fn remote_live_in_flight() -> &'static tokio::sync::Mutex<HashSet<String>> {
    REMOTE_LIVE_IN_FLIGHT.get_or_init(|| tokio::sync::Mutex::new(HashSet::new()))
}

struct SpectatorCapabilityEntry {
    connection_identity: String,
    platform_id: String,
    supported: bool,
    checked_at: Instant,
}

static SPECTATOR_CAPABILITY_CACHE: OnceLock<tokio::sync::Mutex<Option<SpectatorCapabilityEntry>>> =
    OnceLock::new();

fn spectator_capability_cache() -> &'static tokio::sync::Mutex<Option<SpectatorCapabilityEntry>> {
    SPECTATOR_CAPABILITY_CACHE.get_or_init(|| tokio::sync::Mutex::new(None))
}

struct LcuSpectateCapabilityEntry {
    connection_identity: String,
    available: bool,
    checked_at: Instant,
}

static LCU_SPECTATE_CAPABILITY_CACHE: OnceLock<
    tokio::sync::Mutex<Option<LcuSpectateCapabilityEntry>>,
> = OnceLock::new();

fn lcu_spectate_capability_cache() -> &'static tokio::sync::Mutex<Option<LcuSpectateCapabilityEntry>> {
    LCU_SPECTATE_CAPABILITY_CACHE.get_or_init(|| tokio::sync::Mutex::new(None))
}

fn remote_live_cache_key(platform_id: &str, puuid: &str) -> String {
    format!("{}:{puuid}", platform_id.to_ascii_uppercase())
}

fn remote_live_cache_ttl(state: &str) -> Duration {
    match state {
        "in-game" => Duration::from_secs(8),
        "not-in-game" => Duration::from_secs(18),
        "forbidden" | "unsupported" => Duration::from_secs(5 * 60),
        "rate-limited" => Duration::from_secs(30),
        _ => Duration::from_secs(20),
    }
}

fn is_valid_remote_puuid(puuid: &str) -> bool {
    let value = puuid.trim();
    (16..=128).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn remote_checked_at() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn remote_spectate_unavailable(reason: Option<&'static str>) -> SpectateAvailability {
    SpectateAvailability {
        available: false,
        reason,
    }
}

fn remote_snapshot(
    puuid: &str,
    platform_id: &str,
    state: &'static str,
    source: Option<&'static str>,
    game: Option<RemoteLiveGame>,
    spectate: SpectateAvailability,
    error_code: Option<&'static str>,
) -> RemoteLiveGameSnapshot {
    RemoteLiveGameSnapshot {
        puuid: puuid.to_owned(),
        platform_id: platform_id.to_owned(),
        state,
        source,
        game,
        spectate,
        error_code,
        checked_at: remote_checked_at(),
    }
}

async fn cached_remote_live_game(key: &str, force_refresh: bool) -> Option<RemoteLiveGameSnapshot> {
    if force_refresh {
        return None;
    }
    let mut cache = remote_live_cache().lock().await;
    let Some(entry) = cache.entries.get(key) else {
        return None;
    };
    if entry.expires_at > Instant::now() {
        return Some(entry.snapshot.clone());
    }
    cache.entries.remove(key);
    None
}

async fn store_remote_live_game(snapshot: RemoteLiveGameSnapshot) {
    let key = remote_live_cache_key(&snapshot.platform_id, &snapshot.puuid);
    let ttl = remote_live_cache_ttl(snapshot.state);
    let mut cache = remote_live_cache().lock().await;
    if cache.entries.len() >= 256 {
        if let Some(oldest_key) = cache.entries.keys().next().cloned() {
            cache.entries.remove(&oldest_key);
        }
    }
    cache.entries.insert(
        key,
        RemoteLiveCacheEntry {
            snapshot,
            expires_at: Instant::now() + ttl,
        },
    );
}

async fn fetch_remote_live_game_once(
    client: &Client,
    context: &SgpRequestContext,
    puuid: &str,
) -> Result<RemoteGameProbe, BridgeError> {
    let url = format!(
        "{}/gsm/v1/ledge/region/{}/puuid/{}?__sgpServerId={}",
        context.base_url,
        context.platform_id,
        puuid,
        context.platform_id,
    );
    let response = sgp_get_with_retry(client, &url, &context.access_token).await?;
    let status = response.status();
    if status == reqwest::StatusCode::OK {
        let payload = response.json::<Value>().await.map_err(|_| {
            BridgeError::LeagueClientRequest("SGP returned an unsupported live game response".to_owned())
        })?;
        return Ok(RemoteGameProbe::InGame(payload));
    }
    Ok(match status {
        reqwest::StatusCode::UNAUTHORIZED => RemoteGameProbe::Unauthorized,
        reqwest::StatusCode::FORBIDDEN => RemoteGameProbe::Forbidden,
        reqwest::StatusCode::NOT_FOUND => RemoteGameProbe::NotInGame,
        reqwest::StatusCode::GONE => RemoteGameProbe::Unsupported,
        reqwest::StatusCode::TOO_MANY_REQUESTS => RemoteGameProbe::RateLimited,
        status if status.is_server_error() => RemoteGameProbe::ServiceUnavailable,
        _ => RemoteGameProbe::ServiceUnavailable,
    })
}

async fn fetch_remote_live_game_raw(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
) -> Result<RemoteGameProbe, BridgeError> {
    let mut context = sgp_request_context_for_platform(client, connection, Some(platform_id)).await?;
    for attempt in 0..2 {
        match fetch_remote_live_game_once(client, &context, puuid).await? {
            RemoteGameProbe::Unauthorized if attempt == 0 => {
                invalidate_sgp_context().await;
                context = sgp_request_context_for_platform(client, connection, Some(platform_id)).await?;
            }
            result => return Ok(result),
        }
    }
    Ok(RemoteGameProbe::Unauthorized)
}

async fn remote_404_capability(
    client: &Client,
    connection: &LcuConnection,
    platform_id: &str,
) -> Option<bool> {
    {
        let cache = spectator_capability_cache().lock().await;
        if let Some(entry) = cache.as_ref().filter(|entry| {
            entry.checked_at.elapsed() < Duration::from_secs(30 * 60)
                && entry.platform_id == platform_id
                && entry.connection_identity == connection_identity(connection)
        }) {
            return Some(entry.supported);
        }
    }

    let phase = lcu_get::<String>(client, connection, "/lol-gameflow/v1/gameflow-phase")
        .await
        .ok()
        .map(|value| normalize_phase(&value));
    if phase != Some("in-game") {
        return None;
    }
    let summoner = lcu_get::<LcuSummoner>(client, connection, "/lol-summoner/v1/current-summoner")
        .await
        .ok()?;
    if !is_valid_remote_puuid(&summoner.puuid) {
        return None;
    }
    let probe = fetch_remote_live_game_raw(client, connection, &summoner.puuid, platform_id)
        .await
        .ok()?;
    let supported = match probe {
        RemoteGameProbe::InGame(_) => true,
        RemoteGameProbe::NotInGame | RemoteGameProbe::Unsupported => false,
        RemoteGameProbe::Forbidden | RemoteGameProbe::Unauthorized => false,
        RemoteGameProbe::RateLimited | RemoteGameProbe::ServiceUnavailable => return None,
    };
    let mut cache = spectator_capability_cache().lock().await;
    *cache = Some(SpectatorCapabilityEntry {
        connection_identity: connection_identity(connection),
        platform_id: platform_id.to_owned(),
        supported,
        checked_at: Instant::now(),
    });
    Some(supported)
}

fn payload_root(payload: &Value) -> Value {
    if let Some(json) = payload.get("json").and_then(Value::as_str) {
        if let Ok(decoded) = serde_json::from_str::<Value>(json) {
            return decoded;
        }
    }
    payload.clone()
}

fn find_remote_game(value: &Value) -> Option<&Value> {
    match value {
        Value::Object(map) => {
            if map.contains_key("teamOne")
                || map.contains_key("teamTwo")
                || map.contains_key("blueTeam")
                || map.contains_key("redTeam")
            {
                return Some(value);
            }
            if let Some(game) = map.get("game").and_then(find_remote_game) {
                return Some(game);
            }
            map.values().find_map(find_remote_game)
        }
        Value::Array(items) => items.iter().find_map(find_remote_game),
        _ => None,
    }
}

fn first_string(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| string_field(value, key))
}

fn first_string_or_number(value: &Value, keys: &[&str]) -> Option<String> {
    keys.iter()
        .find_map(|key| string_or_number_field(value, key))
}

fn first_int(value: &Value, keys: &[&str]) -> Option<i64> {
    keys.iter().find_map(|key| {
        let candidate = value.get(*key)?;
        candidate
            .as_i64()
            .or_else(|| candidate.as_u64().and_then(|number| i64::try_from(number).ok()))
            .or_else(|| candidate.as_str().and_then(|raw| raw.trim().parse::<i64>().ok()))
    })
}

fn array_ints(value: &Value, keys: &[&str]) -> Vec<i64> {
    for key in keys {
        let Some(items) = value.get(*key).and_then(Value::as_array) else {
            continue;
        };
        let values = items
            .iter()
            .filter_map(|item| match item {
                Value::Object(_) => first_int(item, &["id", "perkId", "spellId"]),
                _ => item
                    .as_i64()
                    .or_else(|| item.as_str().and_then(|raw| raw.parse::<i64>().ok())),
            })
            .collect::<Vec<_>>();
        if !values.is_empty() {
            return values;
        }
    }
    Vec::new()
}

fn remote_player_from_value(value: &Value, team_id: i64, target_puuid: &str) -> Option<RemoteLiveGamePlayer> {
    let puuid = first_string(value, &["puuid", "playerPuuid", "summonerPuuid", "id"])?;
    if puuid.trim().is_empty() || !is_valid_remote_puuid(&puuid) {
        return None;
    }
    let mut spell_ids = array_ints(value, &["spellIds"]);
    if spell_ids.is_empty() {
        spell_ids = [first_int(value, &["spell1Id", "spellOneId"]), first_int(value, &["spell2Id", "spellTwoId"])]
            .into_iter()
            .flatten()
            .collect();
    }
    let perk_ids = array_ints(value, &["perkIds", "perks"]);
    Some(RemoteLiveGamePlayer {
        puuid: puuid.clone(),
        game_name: first_string(value, &["gameName", "riotIdGameName", "summonerName", "displayName"]),
        tag_line: first_string(value, &["tagLine", "gameTag", "riotIdTagline"]),
        profile_icon_id: first_int(value, &["profileIconId", "profileIcon", "icon"]),
        champion_id: first_int(value, &["championId", "championID"]),
        spell_ids,
        perk_ids,
        team_id,
        position: first_string(value, &["position", "selectedPosition", "teamPosition"]),
        is_current_user: puuid.eq_ignore_ascii_case(target_puuid),
        is_friend: false,
    })
}

fn remote_team(value: Option<&Value>, team_id: i64, target_puuid: &str) -> Vec<RemoteLiveGamePlayer> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| remote_player_from_value(item, team_id, target_puuid))
                .collect()
        })
        .unwrap_or_default()
}

fn queue_display_name(queue_id: Option<i64>, game_mode: Option<&str>) -> Option<String> {
    let name = match queue_id {
        Some(420) => "单双排",
        Some(440) => "灵活组排",
        Some(450) => "极地大乱斗",
        Some(1700) | Some(1710) => "斗魂竞技场",
        _ => return game_mode.map(str::to_owned),
    };
    Some(name.to_owned())
}

fn normalize_remote_live_game(
    payload: &Value,
    target_puuid: &str,
    _platform_id: &str,
) -> Result<RemoteLiveGame, BridgeError> {
    let decoded = payload_root(payload);
    let game = find_remote_game(&decoded).ok_or_else(|| {
        BridgeError::LeagueClientRequest("SGP live game payload is missing game data".to_owned())
    })?;
    let game_id = first_string_or_number(game, &["gameId", "id"])
        .ok_or_else(|| BridgeError::LeagueClientRequest("SGP live game payload is missing game id".to_owned()))?;
    let queue_id = first_int(game, &["queueId", "gameQueueConfigId"]);
    let game_mode = first_string(game, &["gameMode", "mode"]);
    let blue_team = remote_team(
        game.get("teamOne").or_else(|| game.get("blueTeam")),
        100,
        target_puuid,
    );
    let red_team = remote_team(
        game.get("teamTwo").or_else(|| game.get("redTeam")),
        200,
        target_puuid,
    );
    Ok(RemoteLiveGame {
        game_id,
        queue_id,
        queue_name: first_string(game, &["queueName", "queueDescription"])
            .or_else(|| queue_display_name(queue_id, game_mode.as_deref())),
        map_id: first_int(game, &["mapId", "mapID"]),
        map_name: first_string(game, &["mapName", "mapStringId"]),
        game_mode,
        game_type: first_string(game, &["gameType"]),
        game_start_time: first_int(game, &["gameStartTime", "gameCreation", "startTime"]),
        game_length_seconds: first_int(game, &["gameLengthSeconds", "gameLength", "lengthSeconds"]),
        blue_team,
        red_team,
    })
}

fn spectator_launch_context(payload: &Value, game_id: &str) -> Option<SpectatorLaunchContext> {
    let decoded = payload_root(payload);
    let game = find_remote_game(&decoded).unwrap_or(&decoded);
    let spectator_key = first_string(game, &["spectatorKey"]);
    let observer_encryption_key = first_string(game, &["observerEncryptionKey", "encryptionKey"]);
    let observer_server_ip = first_string(game, &["observerServerIp", "serverIp", "server"]);
    let observer_server_port = first_int(game, &["observerServerPort", "serverPort", "port"]);
    if spectator_key.is_none()
        || observer_encryption_key.is_none()
        || observer_server_ip.is_none()
        || observer_server_port.is_none()
    {
        return None;
    }
    Some(SpectatorLaunchContext {
        game_id: game_id.to_owned(),
        game_queue_type: first_string(game, &["gameQueueType", "queueType", "gameType"]),
        spectator_key,
        observer_encryption_key,
        observer_server_ip,
        observer_server_port,
    })
}

async fn lcu_spectate_capability(client: &Client, connection: &LcuConnection) -> bool {
    let identity = connection_identity(connection);
    {
        let cache = lcu_spectate_capability_cache().lock().await;
        if let Some(entry) = cache.as_ref().filter(|entry| {
            entry.checked_at.elapsed() < Duration::from_secs(5 * 60)
                && entry.connection_identity == identity
        }) {
            return entry.available;
        }
    }
    let url = format!(
        "{}://127.0.0.1:{}/lol-spectator/v1/spectate/config",
        connection.protocol, connection.port
    );
    let available = client
        .get(url)
        .basic_auth("riot", Some(&connection.token))
        .send()
        .await
        .map(|response| response.status().is_success())
        .unwrap_or(false);
    let mut cache = lcu_spectate_capability_cache().lock().await;
    *cache = Some(LcuSpectateCapabilityEntry {
        connection_identity: identity,
        available,
        checked_at: Instant::now(),
    });
    available
}

async fn remote_spectate_from_payload(
    client: &Client,
    connection: &LcuConnection,
    payload: &Value,
    game: &RemoteLiveGame,
) -> SpectateAvailability {
    let Some(_) = spectator_launch_context(payload, &game.game_id) else {
        return remote_spectate_unavailable(Some("当前对局暂未提供可用的观战上下文"));
    };
    if lcu_spectate_capability(client, connection).await {
        SpectateAvailability {
            available: true,
            reason: None,
        }
    } else {
        remote_spectate_unavailable(Some("当前客户端或该模式暂不允许观战"))
    }
}

async fn build_remote_live_snapshot(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
    probe: RemoteGameProbe,
) -> Result<RemoteLiveGameSnapshot, BridgeError> {
    let snapshot = match probe {
        RemoteGameProbe::InGame(payload) => {
            let game = normalize_remote_live_game(&payload, puuid, platform_id)?;
            let spectate = remote_spectate_from_payload(client, connection, &payload, &game).await;
            remote_snapshot(
                puuid,
                platform_id,
                "in-game",
                Some("sgp-spectator"),
                Some(game),
                spectate,
                None,
            )
        }
        RemoteGameProbe::NotInGame => remote_snapshot(
            puuid,
            platform_id,
            "not-in-game",
            Some("sgp-spectator"),
            None,
            remote_spectate_unavailable(None),
            Some("not-in-game"),
        ),
        RemoteGameProbe::Unauthorized => remote_snapshot(
            puuid,
            platform_id,
            "unavailable",
            None,
            None,
            remote_spectate_unavailable(None),
            Some("unauthorized"),
        ),
        RemoteGameProbe::Forbidden => remote_snapshot(
            puuid,
            platform_id,
            "forbidden",
            Some("sgp-spectator"),
            None,
            remote_spectate_unavailable(None),
            Some("forbidden"),
        ),
        RemoteGameProbe::Unsupported => remote_snapshot(
            puuid,
            platform_id,
            "unsupported",
            Some("sgp-spectator"),
            None,
            remote_spectate_unavailable(None),
            Some("unsupported"),
        ),
        RemoteGameProbe::RateLimited => remote_snapshot(
            puuid,
            platform_id,
            "rate-limited",
            Some("sgp-spectator"),
            None,
            remote_spectate_unavailable(None),
            Some("rate-limited"),
        ),
        RemoteGameProbe::ServiceUnavailable => remote_snapshot(
            puuid,
            platform_id,
            "unavailable",
            Some("sgp-spectator"),
            None,
            remote_spectate_unavailable(None),
            Some("unavailable"),
        ),
    };
    Ok(snapshot)
}

#[tauri::command]
pub async fn get_remote_live_game(
    puuid: String,
    platform_id: Option<String>,
    force_refresh: Option<bool>,
) -> Result<RemoteLiveGameSnapshot, BridgeError> {
    let puuid = puuid.trim().to_owned();
    if !is_valid_remote_puuid(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid remote player identifier".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let platform = match platform_id {
        Some(value) => normalize_supported_platform_id(&value)?,
        None => current_connection_platform(&connection).ok_or_else(|| {
            BridgeError::LeagueClientRequest("SGP region is unavailable".to_owned())
        })?,
    };
    let key = remote_live_cache_key(&platform, &puuid);
    if let Some(snapshot) = cached_remote_live_game(&key, force_refresh.unwrap_or(false)).await {
        return Ok(snapshot);
    }

    let client = lcu_client()?;
    loop {
        let acquired = remote_live_in_flight().lock().await.insert(key.clone());
        if acquired {
            break;
        }
        tokio::time::sleep(Duration::from_millis(40)).await;
        if let Some(snapshot) = cached_remote_live_game(&key, false).await {
            return Ok(snapshot);
        }
    }
    let result = async {
        let probe = fetch_remote_live_game_raw(&client, &connection, &puuid, &platform).await?;
        let probe = if matches!(probe, RemoteGameProbe::NotInGame) {
            match remote_404_capability(&client, &connection, &platform).await {
                Some(true) => RemoteGameProbe::NotInGame,
                Some(false) => RemoteGameProbe::Unsupported,
                None => RemoteGameProbe::ServiceUnavailable,
            }
        } else {
            probe
        };
        let snapshot = build_remote_live_snapshot(&client, &connection, &puuid, &platform, probe).await?;
        store_remote_live_game(snapshot.clone()).await;
        Ok::<_, BridgeError>(snapshot)
    }
    .await;
    remote_live_in_flight().lock().await.remove(&key);
    result
}

async fn launch_spectate_context(
    client: &Client,
    connection: &LcuConnection,
    context: &SpectatorLaunchContext,
) -> Result<(), &'static str> {
    let body = serde_json::json!({
        "gameId": context.game_id,
        "gameQueueType": context.game_queue_type,
        "spectatorKey": context.spectator_key,
        "observerEncryptionKey": context.observer_encryption_key,
        "observerServerIp": context.observer_server_ip,
        "observerServerPort": context.observer_server_port,
        "dropInSpectateGameId": Value::Null,
        "allowObserveMode": true,
    });
    let url = format!(
        "{}://127.0.0.1:{}/lol-spectator/v1/spectate/launch",
        connection.protocol, connection.port
    );
    let response = client
        .post(url)
        .basic_auth("riot", Some(&connection.token))
        .json(&body)
        .send()
        .await
        .map_err(|_| "client-unavailable")?;
    let status = response.status();
    if status.is_success() {
        Ok(())
    } else if status == reqwest::StatusCode::FORBIDDEN {
        Err("not-allowed")
    } else if status == reqwest::StatusCode::NOT_FOUND || status == reqwest::StatusCode::GONE {
        Err("unsupported")
    } else {
        Err("failed")
    }
}

#[tauri::command]
pub async fn launch_remote_spectate(
    puuid: String,
    platform_id: Option<String>,
) -> Result<SpectateLaunchResult, BridgeError> {
    let puuid = puuid.trim().to_owned();
    if !is_valid_remote_puuid(&puuid) {
        return Ok(SpectateLaunchResult {
            success: false,
            status: "failed",
            message: Some("当前玩家标识无效"),
        });
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let platform = match platform_id {
        Some(value) => normalize_supported_platform_id(&value)?,
        None => current_connection_platform(&connection).ok_or_else(|| {
            BridgeError::LeagueClientRequest("SGP region is unavailable".to_owned())
        })?,
    };
    let client = lcu_client()?;
    let probe = fetch_remote_live_game_raw(&client, &connection, &puuid, &platform).await?;
    let RemoteGameProbe::InGame(payload) = probe else {
        return Ok(SpectateLaunchResult {
            success: false,
            status: match probe {
                RemoteGameProbe::NotInGame => "not-in-game",
                RemoteGameProbe::Forbidden => "not-allowed",
                RemoteGameProbe::Unsupported => "unsupported",
                RemoteGameProbe::RateLimited | RemoteGameProbe::ServiceUnavailable => "failed",
                RemoteGameProbe::Unauthorized => "client-unavailable",
                RemoteGameProbe::InGame(_) => "failed",
            },
            message: Some("当前对局暂时无法观战"),
        });
    };
    let game = normalize_remote_live_game(&payload, &puuid, &platform)?;
    let Some(context) = spectator_launch_context(&payload, &game.game_id) else {
        return Ok(SpectateLaunchResult {
            success: false,
            status: "unsupported",
            message: Some("该对局未提供可用的观战能力"),
        });
    };
    if !lcu_spectate_capability(&client, &connection).await {
        return Ok(SpectateLaunchResult {
            success: false,
            status: "not-allowed",
            message: Some("当前客户端或该模式暂不允许观战"),
        });
    }
    match launch_spectate_context(&client, &connection, &context).await {
        Ok(()) => Ok(SpectateLaunchResult {
            success: true,
            status: "launched",
            message: Some("已请求 League Client 启动观战"),
        }),
        Err(status) => Ok(SpectateLaunchResult {
            success: false,
            status,
            message: Some("League Client 暂未接受观战请求"),
        }),
    }
}
