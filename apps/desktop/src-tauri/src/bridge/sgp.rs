struct LeagueHttpClients {
    lcu: Client,
    #[allow(dead_code)]
    external: Client,
}

static HTTP_CLIENTS: OnceLock<LeagueHttpClients> = OnceLock::new();

fn http_clients() -> &'static LeagueHttpClients {
    HTTP_CLIENTS.get_or_init(|| {
        let build = || {
            Client::builder()
                .danger_accept_invalid_certs(true)
                .no_proxy()
                .timeout(Duration::from_secs(12))
                .build()
                .expect("LeagueRift HTTP client initialization must succeed")
        };
        LeagueHttpClients {
            lcu: build(),
            external: build(),
        }
    })
}

fn lcu_client() -> Result<Client, BridgeError> {
    Ok(http_clients().lcu.clone())
}

#[derive(Clone)]
struct SgpRequestContext {
    platform_id: String,
    base_url: String,
    access_token: String,
    connection_identity: String,
    created_at: Instant,
}

struct SgpContextCache {
    value: Option<SgpRequestContext>,
    ttl: Duration,
}

static SGP_CONTEXT_CACHE: OnceLock<tokio::sync::Mutex<SgpContextCache>> = OnceLock::new();

fn sgp_context_cache() -> &'static tokio::sync::Mutex<SgpContextCache> {
    SGP_CONTEXT_CACHE.get_or_init(|| {
        tokio::sync::Mutex::new(SgpContextCache {
            value: None,
            ttl: Duration::from_secs(45),
        })
    })
}

struct SgpMatchSummaryCache {
    entries: HashMap<String, Arc<Value>>,
}

static SGP_MATCH_SUMMARY_CACHE: OnceLock<tokio::sync::Mutex<SgpMatchSummaryCache>> = OnceLock::new();

fn sgp_match_summary_cache() -> &'static tokio::sync::Mutex<SgpMatchSummaryCache> {
    SGP_MATCH_SUMMARY_CACHE.get_or_init(|| {
        tokio::sync::Mutex::new(SgpMatchSummaryCache {
            entries: HashMap::new(),
        })
    })
}

fn sgp_match_summary_cache_key(platform_id: &str, game_id: &str) -> String {
    format!("{}:{game_id}", platform_id.to_ascii_uppercase())
}

async fn remember_sgp_match_summaries(platform_id: &str, games: &[Arc<Value>]) {
    // 列表与按局查询共用只读战绩，避免持锁复制每场的十人完整统计。
    let mut cache = sgp_match_summary_cache().lock().await;
    for game in games {
        let Some(game_id) = string_or_number_field(game, "gameId") else {
            continue;
        };
        let key = sgp_match_summary_cache_key(platform_id, &game_id);
        if cache.entries.len() >= 512 && !cache.entries.contains_key(&key) {
            if let Some(oldest_key) = cache.entries.keys().next().cloned() {
                cache.entries.remove(&oldest_key);
            }
        }
        cache.entries.insert(key, Arc::clone(game));
    }
}

async fn cached_sgp_match_summary(platform_id: &str, game_id: &str) -> Option<Value> {
    let entry = sgp_match_summary_cache()
        .lock()
        .await
        .entries
        .get(&sgp_match_summary_cache_key(platform_id, game_id))
        .cloned()?;
    Some((*entry).clone())
}

fn connection_identity(connection: &LcuConnection) -> String {
    format!("{}:{}:{}", connection.protocol, connection.port, connection.token)
}

struct LeagueSessionTokenCache {
    token: Option<String>,
    connection_identity: String,
    created_at: Instant,
    ttl: Duration,
}

static LEAGUE_SESSION_TOKEN_CACHE: OnceLock<tokio::sync::Mutex<LeagueSessionTokenCache>> =
    OnceLock::new();

fn league_session_token_cache() -> &'static tokio::sync::Mutex<LeagueSessionTokenCache> {
    LEAGUE_SESSION_TOKEN_CACHE.get_or_init(|| {
        tokio::sync::Mutex::new(LeagueSessionTokenCache {
            token: None,
            connection_identity: String::new(),
            created_at: Instant::now(),
            ttl: Duration::from_secs(45),
        })
    })
}

async fn invalidate_league_session_token() {
    league_session_token_cache().lock().await.token = None;
}

/** 复用 45 秒会话级 league-session-token，避免十人对局开局时重复向 LCU 发起 20 次令牌请求。 */
async fn cached_league_session_token(
    client: &Client,
    connection: &LcuConnection,
) -> Result<String, BridgeError> {
    let identity = connection_identity(connection);
    {
        let cache = league_session_token_cache().lock().await;
        if let Some(token) = &cache.token {
            if cache.connection_identity == identity && cache.created_at.elapsed() < cache.ttl {
                return Ok(token.clone());
            }
        }
    }
    let token: String = lcu_get(
        client,
        connection,
        "/lol-league-session/v1/league-session-token",
    )
    .await?;
    if token.is_empty() {
        return Err(BridgeError::LeagueClientRequest(
            "SGP league session authorization is unavailable".to_owned(),
        ));
    }
    let mut cache = league_session_token_cache().lock().await;
    cache.token = Some(token.clone());
    cache.connection_identity = identity;
    cache.created_at = Instant::now();
    Ok(token)
}

async fn invalidate_sgp_context() {
    sgp_context_cache().lock().await.value = None;
    invalidate_league_session_token().await;
}

async fn sgp_get_with_retry(
    client: &Client,
    url: &str,
    access_token: &str,
) -> Result<reqwest::Response, BridgeError> {
    let retry_delays_ms = [150_u64, 350_u64];
    for attempt in 0..=retry_delays_ms.len() {
        let started = Instant::now();
        let response = match client
            .get(url)
            .header(
                reqwest::header::AUTHORIZATION,
                format!("Bearer {access_token}"),
            )
            .header(
                reqwest::header::USER_AGENT,
                "LeagueOfLegendsClient/14.13.596.7996 (rcp-be-lol-match-history)",
            )
            .send()
            .await
        {
            Ok(response) => {
                record_sgp(url, started, Some(response.status().as_u16()), response.content_length());
                response
            }
            Err(_) if attempt < retry_delays_ms.len() => {
                record_sgp(url, started, None, None);
                tokio::time::sleep(Duration::from_millis(retry_delays_ms[attempt])).await;
                continue;
            }
            Err(_) => {
                record_sgp(url, started, None, None);
                return Err(BridgeError::LeagueClientRequest(
                    "SGP request failed after retry".to_owned(),
                ));
            }
        };
        if matches!(response.status().as_u16(), 429 | 502 | 503 | 504)
            && attempt < retry_delays_ms.len()
        {
            tokio::time::sleep(Duration::from_millis(retry_delays_ms[attempt])).await;
            continue;
        }
        return Ok(response);
    }
    Err(BridgeError::LeagueClientRequest(
        "SGP request failed after retry".to_owned(),
    ))
}

/** 拉取 SGP DETAILS 用于时间线帧数据；对局核心信息由 SUMMARY 提供。 */
async fn fetch_sgp_match_detail_for_platform(
    client: &Client,
    connection: &LcuConnection,
    game_id: &str,
    platform_id: Option<&str>,
) -> Result<Value, BridgeError> {
    let context = sgp_request_context_for_platform(client, connection, platform_id).await?;
    let entry = sgp_details_entry(format!("{}:{}:{game_id}", context.connection_identity, context.platform_id)).await;
    let mut cached = entry.lock().await;
    if let Some((created, payload)) = cached.as_ref().filter(|(created, _)| created.elapsed() < Duration::from_secs(120)) {
        let _ = created;
        record_sgp_cache_hit("sgp.details");
        return Ok(payload.clone());
    }
    let response = sgp_get_with_retry(
        client,
        &format!(
            "{}/match-history-query/v1/products/lol/{}_{}/DETAILS",
            context.base_url,
            context.platform_id.to_ascii_uppercase(),
            game_id,
        ),
        &context.access_token,
    )
    .await?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        invalidate_sgp_context().await;
    }
    let response = response.error_for_status().map_err(|error| {
        BridgeError::LeagueClientRequest(format!(
            "SGP match detail returned HTTP {}",
            error
                .status()
                .map(|status| status.as_u16())
                .unwrap_or_default()
        ))
    })?;
    let payload = response.json::<Value>().await.map_err(|_| {
        BridgeError::LeagueClientRequest("SGP returned an unsupported response".to_owned())
    })?;
    *cached = Some((Instant::now(), payload.clone()));
    Ok(payload)
}

async fn fetch_sgp_timeline_for_platform(
    client: &Client,
    connection: &LcuConnection,
    game_id: &str,
    platform_id: Option<&str>,
) -> Result<Value, BridgeError> {
    let payload = fetch_sgp_match_detail_for_platform(client, connection, game_id, platform_id).await?;
    timeline_from_sgp_payload(&payload)
}

async fn sgp_request_context_for_platform(
    client: &Client,
    connection: &LcuConnection,
    platform_id: Option<&str>,
) -> Result<SgpRequestContext, BridgeError> {
    let platform = match platform_id {
        Some(value) => normalize_supported_platform_id(value)?,
        None => current_connection_platform(connection).ok_or_else(|| {
            BridgeError::LeagueClientRequest("SGP region is unavailable".to_owned())
        })?,
    };
    let base_url = tencent_sgp_base(&platform).ok_or_else(|| {
        BridgeError::LeagueClientRequest("SGP server is unavailable for this region".to_owned())
    })?;
    let identity = connection_identity(connection);
    let mut cache = sgp_context_cache().lock().await;
    if let Some(cached) = cache.value.as_ref().filter(|cached| {
        cached.created_at.elapsed() < cache.ttl
            && cached.platform_id == platform
            && cached.connection_identity == identity
    }) {
        return Ok(cached.clone());
    }
    let entitlement: EntitlementsToken = lcu_get(client, connection, "/entitlements/v1/token").await?;
    if entitlement.access_token.is_empty() {
        return Err(BridgeError::LeagueClientRequest(
            "SGP authorization is unavailable".to_owned(),
        ));
    }
    let context = SgpRequestContext {
        platform_id: platform,
        base_url: base_url.to_owned(),
        access_token: entitlement.access_token,
        connection_identity: identity,
        created_at: Instant::now(),
    };
    cache.value = Some(context.clone());
    Ok(context)
}

fn normalize_sgp_queue_tag(tag: Option<&str>) -> Option<String> {
    let trimmed = tag?.trim();
    if trimmed.is_empty()
        || trimmed.len() > 24
        || !trimmed
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
    {
        return None;
    }
    Some(trimmed.to_owned())
}

#[cfg(test)]
async fn fetch_sgp_match_history(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    start_index: usize,
    count: usize,
    platform_id: Option<&str>,
) -> Result<Vec<Arc<Value>>, BridgeError> {
    fetch_sgp_match_history_with_tag(client, connection, puuid, start_index, count, platform_id, None)
        .await
}

/** 按可选队列标签（如 q_420）向 SGP 查询玩家战绩摘要，未指定标签时不拼空参数。 */
async fn fetch_sgp_match_history_with_tag(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    start_index: usize,
    count: usize,
    platform_id: Option<&str>,
    queue_tag: Option<&str>,
) -> Result<Vec<Arc<Value>>, BridgeError> {
    let context = sgp_request_context_for_platform(client, connection, platform_id).await?;
    let tag = normalize_sgp_queue_tag(queue_tag);
    fetch_sgp_history_page(client, &context, puuid, start_index, count, tag.as_deref()).await
}

async fn fetch_sgp_history_page(
    client: &Client, context: &SgpRequestContext, puuid: &str,
    start_index: usize, count: usize, queue_tag: Option<&str>,
) -> Result<Vec<Arc<Value>>, BridgeError> {
    let mut url = format!(
        "{}/match-history-query/v1/products/lol/player/{puuid}/SUMMARY?startIndex={start_index}&count={count}",
        context.base_url
    );
    if let Some(tag) = queue_tag {
        url.push_str("&tag=");
        url.push_str(tag);
    }
    let response = sgp_get_with_retry(client, &url, &context.access_token).await?;
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        invalidate_sgp_context().await;
    }
    let response = response.error_for_status().map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "SGP match history returned HTTP {}",
                error.status().map(|status| status.as_u16()).unwrap_or_default()
            ))
        })?;
    let bytes = response.bytes().await.map_err(|_| {
        BridgeError::LeagueClientRequest("SGP match history download failed".to_owned())
    })?;
    // 一份长战绩含数百名参赛者，解析时为其余玩家保留网络读取机会。
    let games = tokio::task::spawn_blocking(move || {
        let payload = serde_json::from_slice(&bytes).map_err(|_| {
            BridgeError::LeagueClientRequest("SGP returned an unsupported response".to_owned())
        })?;
        take_history_games(payload).ok_or_else(|| {
            BridgeError::LeagueClientRequest("SGP response did not include match history".to_owned())
        })
    })
    .await
    .map_err(|_| BridgeError::LeagueClientRequest("SGP match history parsing failed".to_owned()))??;
    remember_sgp_match_summaries(&context.platform_id, &games).await;
    Ok(games)
}

async fn fetch_sgp_summoner_by_puuid(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
) -> Result<SgpSummonerProfile, BridgeError> {
    let payload = fetch_sgp_summoner_batch(client, connection, &[puuid], platform_id).await?;
    find_sgp_summoner_profile(&payload, puuid).ok_or_else(|| {
        BridgeError::LeagueClientRequest("SGP response did not include summoner profile".to_owned())
    })
}

async fn fetch_sgp_summoner_batch(
    client: &Client,
    connection: &LcuConnection,
    puuids: &[&str],
    platform_id: &str,
) -> Result<Value, BridgeError> {
    let platform = normalize_supported_platform_id(platform_id)?;
    let base_url = tencent_sgp_base(&platform).ok_or_else(|| {
        BridgeError::LeagueClientRequest("SGP server is unavailable for this region".to_owned())
    })?;
    let league_session_token = cached_league_session_token(client, connection).await?;

    let response = client
        .post(format!(
            "{base_url}/summoner-ledge/v1/regions/{platform}/summoners/puuids"
        ))
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {league_session_token}"),
        )
        .header(
            reqwest::header::USER_AGENT,
            "LeagueOfLegendsClient/14.13.596.7996 (rcp-be-lol-summoner)",
        )
        .json(puuids)
        .send()
        .await
        .map_err(|_| BridgeError::LeagueClientRequest("SGP summoner request failed".to_owned()))?;
    if matches!(
        response.status(),
        reqwest::StatusCode::UNAUTHORIZED | reqwest::StatusCode::FORBIDDEN
    ) {
        invalidate_league_session_token().await;
    }
    let response = response
        .error_for_status()
        .map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "SGP summoner request returned HTTP {}",
                error
                    .status()
                    .map(|status| status.as_u16())
                    .unwrap_or_default()
            ))
        })?;
    let payload = response.json::<Value>().await.map_err(|_| {
        BridgeError::LeagueClientRequest("SGP returned unsupported summoner data".to_owned())
    })?;
    let payload = decode_sgp_json_payload_owned(payload);
    if !payload.is_array() && !payload.is_object() {
        return Err(BridgeError::LeagueClientRequest("SGP returned unsupported summoner data".to_owned()));
    }
    Ok(payload)
}

fn find_sgp_summoner_profile(value: &Value, puuid: &str) -> Option<SgpSummonerProfile> {
    if let Some(candidate_puuid) =
        string_field(value, "puuid").or_else(|| string_field(value, "id"))
    {
        if candidate_puuid.eq_ignore_ascii_case(puuid) {
            let nested = value
                .get("summoner")
                .or_else(|| value.get("profile"))
                .or_else(|| value.get("player"));
            let game_name = string_field(value, "gameName")
                .or_else(|| string_field(value, "displayName"))
                .or_else(|| string_field(value, "summonerName"))
                .or_else(|| nested.and_then(|item| string_field(item, "gameName")))
                .or_else(|| nested.and_then(|item| string_field(item, "displayName")))
                .or_else(|| nested.and_then(|item| string_field(item, "summonerName")));
            let tag_line = string_field(value, "tagLine")
                .or_else(|| string_field(value, "gameTag"))
                .or_else(|| string_field(value, "riotIdTagline"))
                .or_else(|| nested.and_then(|item| string_field(item, "tagLine")))
                .or_else(|| nested.and_then(|item| string_field(item, "gameTag")))
                .or_else(|| nested.and_then(|item| string_field(item, "riotIdTagline")));
            let profile_icon_id = int_field(value, "profileIconId")
                .or_else(|| int_field(value, "profileIcon"))
                .or_else(|| int_field(value, "icon"))
                .or_else(|| nested.and_then(|item| int_field(item, "profileIconId")))
                .or_else(|| nested.and_then(|item| int_field(item, "profileIcon")))
                .or_else(|| nested.and_then(|item| int_field(item, "icon")));
            let summoner_level = int_field(value, "summonerLevel")
                .or_else(|| int_field(value, "level"))
                .or_else(|| nested.and_then(|item| int_field(item, "summonerLevel")))
                .or_else(|| nested.and_then(|item| int_field(item, "level")));
            let privacy = string_field(value, "privacy")
                .or_else(|| nested.and_then(|item| string_field(item, "privacy")));
            return Some(SgpSummonerProfile {
                game_name,
                tag_line,
                profile_icon_id,
                summoner_level,
                privacy: normalize_career_privacy(privacy.as_deref()),
            });
        }
    }

    match value {
        Value::Array(items) => items
            .iter()
            .find_map(|item| find_sgp_summoner_profile(item, puuid)),
        Value::Object(map) => map
            .values()
            .find_map(|item| find_sgp_summoner_profile(item, puuid)),
        _ => None,
    }
}

fn decode_sgp_json_payload_owned(mut payload: Value) -> Value {
    match payload.get_mut("json") {
        Some(Value::String(raw)) => serde_json::from_str(raw).unwrap_or(payload),
        Some(json) if json.is_object() || json.is_array() => json.take(),
        _ => payload,
    }
}

fn take_history_games(mut payload: Value) -> Option<Vec<Arc<Value>>> {
    fn take_array(root: &mut Value) -> Option<Vec<Value>> {
        for path in ["/games/games", "/games", ""] {
            if let Some(Value::Array(games)) = root.pointer_mut(path) {
                return Some(std::mem::take(games));
            }
        }
        None
    }
    let games = take_array(&mut payload)
        .or_else(|| take_array(&mut decode_sgp_json_payload_owned(payload)))?;
    Some(games.into_iter().map(|game| Arc::new(decode_sgp_json_payload_owned(game))).collect())
}

#[cfg(test)]
fn extract_history_games(payload: &Value) -> Option<Vec<Arc<Value>>> {
    take_history_games(payload.clone())
}

fn tencent_sgp_base(platform: &str) -> Option<&'static str> {
    match platform.to_ascii_uppercase().as_str() {
        "HN1" => Some("https://hn1-k8s-sgp.lol.qq.com:21019"),
        "HN10" => Some("https://hn10-k8s-sgp.lol.qq.com:21019"),
        "TJ100" => Some("https://tj100-sgp.lol.qq.com:21019"),
        "TJ101" => Some("https://tj101-sgp.lol.qq.com:21019"),
        "NJ100" => Some("https://nj100-sgp.lol.qq.com:21019"),
        "GZ100" => Some("https://gz100-sgp.lol.qq.com:21019"),
        "CQ100" => Some("https://cq100-sgp.lol.qq.com:21019"),
        "BGP2" => Some("https://bgp2-k8s-sgp.lol.qq.com:21019"),
        "PBE" => Some("https://pbe-sgp.lol.qq.com:21019"),
        "PREPBE" => Some("https://prepbe-sgp.lol.qq.com:21019"),
        _ => None,
    }
}

fn normalize_supported_platform_id(value: &str) -> Result<String, BridgeError> {
    let platform = value.trim().to_ascii_uppercase();
    let platform = platform.strip_prefix("TENCENT_").unwrap_or(&platform);
    if platform.is_empty()
        || platform.len() > 16
        || !platform.bytes().all(|byte| byte.is_ascii_alphanumeric())
        || tencent_sgp_base(platform).is_none()
    {
        return Err(BridgeError::LeagueClientRequest(
            "unsupported search region".to_owned(),
        ));
    }
    Ok(platform.to_owned())
}

const TENCENT_SEARCH_REGIONS: [(&str, &str); 10] = [
    ("HN1", "艾欧尼亚"),
    ("HN10", "黑色玫瑰"),
    ("NJ100", "联盟一区"),
    ("GZ100", "联盟二区"),
    ("CQ100", "联盟三区"),
    ("TJ100", "联盟四区"),
    ("TJ101", "联盟五区"),
    ("BGP2", "峡谷之巅"),
    ("PBE", "体验服"),
    ("PREPBE", "预体验服"),
];

fn current_connection_platform(connection: &LcuConnection) -> Option<String> {
    [connection.rso_platform_id.as_deref(), connection.region.as_deref()]
        .into_iter()
        .flatten()
        .filter(|value| !value.trim().is_empty())
        .find_map(|value| normalize_supported_platform_id(value).ok())
}

fn resolve_search_platform(
    region: Option<&str>,
    connection: &LcuConnection,
) -> Result<String, BridgeError> {
    let current_platform = current_connection_platform(connection);
    let region = region.unwrap_or("").trim();
    if region.is_empty() || matches!(region, "当前大区" | "艾欧尼亚（当前）") {
        return current_platform.ok_or_else(|| {
            BridgeError::LeagueClientRequest("current League region is unavailable".to_owned())
        });
    }

    explicit_search_platform(region)
}

fn explicit_search_platform(region: &str) -> Result<String, BridgeError> {
    let platform = TENCENT_SEARCH_REGIONS.iter().find_map(|(platform, name)| {
        (*name == region.trim()).then_some(*platform)
    });
    normalize_supported_platform_id(platform.unwrap_or(region))
}

fn platform_display_name(platform_id: &str) -> String {
    let platform = platform_id.to_ascii_uppercase();
    let platform = platform.strip_prefix("TENCENT_").unwrap_or(&platform);
    TENCENT_SEARCH_REGIONS.iter().find_map(|(id, name)| {
        (*id == platform).then_some(*name)
    }).unwrap_or(platform).to_owned()
}

async fn fetch_ranked(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
) -> Result<Vec<RankedEntry>, BridgeError> {
    match fetch_sgp_ranked(client, connection, puuid).await {
        Ok(entries) => Ok(entries),
        Err(_) => fetch_lcu_ranked(client, connection, puuid).await,
    }
}

async fn fetch_ranked_for_platform(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
) -> Result<Vec<RankedEntry>, BridgeError> {
    let current_platform = current_connection_platform(connection);
    let normalized_platform = normalize_supported_platform_id(platform_id)?;
    match fetch_sgp_ranked_for_platform(client, connection, puuid, &normalized_platform).await {
        Ok(entries) => Ok(entries),
        Err(error) if Some(normalized_platform.as_str()) == current_platform.as_deref() => {
            fetch_lcu_ranked(client, connection, puuid)
                .await
                .or(Err(error))
        }
        Err(error) => Err(error),
    }
}

async fn fetch_sgp_ranked(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
) -> Result<Vec<RankedEntry>, BridgeError> {
    let platform = current_connection_platform(connection)
        .ok_or_else(|| BridgeError::LeagueClientRequest("SGP region is unavailable".to_owned()))?;
    fetch_sgp_ranked_for_platform(client, connection, puuid, &platform).await
}

async fn fetch_sgp_ranked_for_platform(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
) -> Result<Vec<RankedEntry>, BridgeError> {
    let platform = normalize_supported_platform_id(platform_id)?;
    let base_url = tencent_sgp_base(&platform).ok_or_else(|| {
        BridgeError::LeagueClientRequest("SGP server is unavailable for this region".to_owned())
    })?;
    let league_session_token = cached_league_session_token(client, connection).await?;

    let response = client
        .get(format!(
            "{base_url}/leagues-ledge/v2/rankedStats/puuid/{puuid}"
        ))
        .header(
            reqwest::header::AUTHORIZATION,
            format!("Bearer {league_session_token}"),
        )
        .header(
            reqwest::header::USER_AGENT,
            "LeagueOfLegendsClient/14.13.596.7996 (rcp-be-lol-match-history)",
        )
        .send()
        .await
        .map_err(|_| BridgeError::LeagueClientRequest("SGP ranked request failed".to_owned()))?;
    if matches!(
        response.status(),
        reqwest::StatusCode::UNAUTHORIZED | reqwest::StatusCode::FORBIDDEN
    ) {
        invalidate_league_session_token().await;
    }
    let response = response
        .error_for_status()
        .map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "SGP ranked request returned HTTP {}",
                error
                    .status()
                    .map(|status| status.as_u16())
                    .unwrap_or_default()
            ))
        })?;
    let ranked_stats = response.json::<SgpRankedStats>().await.map_err(|_| {
        BridgeError::LeagueClientRequest("SGP returned unsupported ranked data".to_owned())
    })?;
    Ok(map_sgp_ranked_queues(ranked_stats.queues))
}

async fn fetch_lcu_ranked(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
) -> Result<Vec<RankedEntry>, BridgeError> {
    let ranked_path = format!("/lol-ranked/v1/ranked-stats/{puuid}");
    let ranked_stats: LcuRankedStats = lcu_get(client, connection, &ranked_path).await?;
    Ok(map_lcu_ranked_queues(ranked_stats.queues))
}

fn is_supported_ranked_queue(queue: &str) -> bool {
    matches!(queue, "RANKED_SOLO_5x5" | "RANKED_FLEX_SR")
}

fn map_sgp_ranked_queues(queues: Vec<SgpRankedQueue>) -> Vec<RankedEntry> {
    queues
        .into_iter()
        .filter(|entry| is_supported_ranked_queue(&entry.queue_type))
        .filter_map(|entry| {
            Some(RankedEntry {
                queue: entry.queue_type,
                tier: entry.tier?,
                division: entry.rank?,
                league_points: entry.league_points?,
                wins: entry.wins?,
                losses: entry.losses?,
                source: "sgp",
                previous_season_end_tier: entry.previous_season_end_tier,
                previous_season_end_division: entry.previous_season_end_division,
                previous_season_end_league_points: entry.previous_season_end_league_points,
                previous_season_highest_tier: entry.previous_season_highest_tier,
                previous_season_highest_division: entry.previous_season_highest_division,
                previous_season_highest_league_points: entry.previous_season_highest_league_points,
                highest_tier: entry.highest_tier,
                highest_division: entry.highest_division,
                highest_league_points: entry.highest_league_points,
            })
        })
        .collect()
}

fn map_lcu_ranked_queues(queues: Vec<LcuRankedQueue>) -> Vec<RankedEntry> {
    queues
        .into_iter()
        .filter(|entry| is_supported_ranked_queue(&entry.queue_type))
        .filter_map(|entry| {
            Some(RankedEntry {
                queue: entry.queue_type,
                tier: entry.tier,
                division: entry.division,
                league_points: entry.league_points?,
                wins: entry.wins?,
                losses: entry.losses?,
                source: "lcu",
                previous_season_end_tier: entry.previous_season_end_tier,
                previous_season_end_division: entry.previous_season_end_division,
                previous_season_end_league_points: entry.previous_season_end_league_points,
                previous_season_highest_tier: entry.previous_season_highest_tier,
                previous_season_highest_division: entry.previous_season_highest_division,
                previous_season_highest_league_points: entry.previous_season_highest_league_points,
                highest_tier: entry.highest_tier,
                highest_division: entry.highest_division,
                highest_league_points: entry.highest_league_points,
            })
        })
        .collect()
}

async fn fetch_gameflow_phase(
    client: &Client,
    connection: &LcuConnection,
) -> Result<String, BridgeError> {
    lcu_get(client, connection, "/lol-gameflow/v1/gameflow-phase").await
}

async fn fetch_friends(
    client: &Client,
    connection: &LcuConnection,
) -> Result<Vec<LeagueFriend>, BridgeError> {
    Ok(fetch_friend_profiles(client, connection)
        .await?
        .into_iter()
        .map(|friend| LeagueFriend {
            id: friend.id,
            game_name: friend.game_name,
            availability: friend.availability,
            game_status: friend.game_status,
        })
        .collect())
}

#[cfg(test)]
mod sgp_platform_tests {
    use super::*;

    fn connection(rso_platform_id: Option<&str>, region: Option<&str>) -> LcuConnection {
        LcuConnection {
            protocol: "https".to_owned(),
            port: 1234,
            token: "test-token".to_owned(),
            region: region.map(str::to_owned),
            rso_platform_id: rso_platform_id.map(str::to_owned),
        }
    }

    #[test]
    fn falls_back_to_supported_region_when_rso_platform_is_not_an_sgp_id() {
        assert_eq!(
            current_connection_platform(&connection(Some("CN"), Some("HN1"))),
            Some("HN1".to_owned())
        );
    }

    #[test]
    fn prefers_supported_rso_platform_over_region_fallback() {
        assert_eq!(
            current_connection_platform(&connection(Some("HN10"), Some("HN1"))),
            Some("HN10".to_owned())
        );
    }
}

fn decode_sgp_json_payload(payload: &Value) -> Value {
    match payload.get("json") {
        Some(Value::String(encoded)) => serde_json::from_str(encoded).unwrap_or_else(|_| payload.clone()),
        Some(json) if json.is_object() || json.is_array() => json.clone(),
        _ => payload.clone(),
    }
}

fn timeline_from_sgp_payload(payload: &Value) -> Result<Value, BridgeError> {
    let timeline = decode_sgp_json_payload(payload);
    if timeline.get("frames").and_then(Value::as_array).is_some() {
        Ok(timeline)
    } else {
        Err(BridgeError::LeagueClientRequest("SGP response did not include timeline frames".to_owned()))
    }
}

include!("sgp_details_cache.rs");
