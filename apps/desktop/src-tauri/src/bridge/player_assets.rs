async fn fetch_sgp_player_asset_summary(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform: &str,
) -> PlayerAssetSummaryResult {
    let Some(base_url) = tencent_sgp_base(platform) else {
        return player_asset_result(
            puuid,
            platform,
            "unavailable",
            Some("PLAYER_PLATFORM_UNKNOWN"),
        );
    };
    fetch_player_assets_from_base(client, connection, puuid, platform, base_url).await
}

async fn fetch_player_assets_from_base(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform: &str,
    base_url: &str,
) -> PlayerAssetSummaryResult {
    for attempt in 0..2 {
        // 刷新 League Session 令牌，用于唯一允许的一次 401 重试。
        let token = match lcu_get::<String>(
            client,
            connection,
            "/lol-league-session/v1/league-session-token",
        )
        .await
        {
            Ok(token) if !token.trim().is_empty() => token,
            _ => {
                asset_diagnostic(
                    "token",
                    platform,
                    None,
                    0,
                    0,
                    0,
                    Some("ASSET_TOKEN_UNAVAILABLE"),
                );
                return player_asset_result(
                    puuid,
                    platform,
                    "error",
                    Some("ASSET_TOKEN_UNAVAILABLE"),
                );
            }
        };
        let response = match client
            .post(sgp_player_asset_url(base_url, puuid))
            .bearer_auth(token)
            .header(
                reqwest::header::USER_AGENT,
                "LeagueOfLegendsClient/14.13.596.7996 (rcp-be-lol-challenges)",
            )
            .header(reqwest::header::CONTENT_TYPE, "application/json")
            .json(&Vec::<Value>::new())
            .send()
            .await
        {
            Ok(response) => response,
            Err(_) => {
                asset_diagnostic(
                    "request",
                    platform,
                    None,
                    0,
                    0,
                    0,
                    Some("SERVICE_UNAVAILABLE"),
                );
                return player_asset_result(puuid, platform, "error", Some("SERVICE_UNAVAILABLE"));
            }
        };
        let status = response.status().as_u16();
        eprintln!(
            "[player-assets] stage=http targetPlatform={platform} httpStatus={status} commonBaseUrl={base_url} targetPuuidEmpty={} tokenSource=lcu tokenType=league-session attempt={attempt}",
            puuid.is_empty()
        );
        if status == 401 && attempt == 0 {
            continue;
        }
        if !response.status().is_success() {
            let code = match status {
                401 => "ASSET_HTTP_401",
                403 => "ASSET_HTTP_403",
                404 => "ASSET_HTTP_404",
                429 => "RATE_LIMITED",
                _ => "SERVICE_UNAVAILABLE",
            };
            asset_diagnostic("http", platform, Some(status), 0, 0, 0, Some(code));
            return player_asset_result(puuid, platform, "error", Some(code));
        }
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("unknown")
            .to_owned();
        let payload = match response.json::<Value>().await {
            Ok(payload) => payload,
            Err(_) => {
                asset_diagnostic(
                    "json",
                    platform,
                    Some(status),
                    0,
                    0,
                    0,
                    Some("ASSET_INVALID_JSON"),
                );
                return player_asset_result(
                    puuid,
                    platform,
                    "unavailable",
                    Some("ASSET_INVALID_JSON"),
                );
            }
        };
        let payload = decode_sgp_json_payload_owned(payload);
        let keys = payload
            .as_object()
            .map(|object| object.keys().cloned().collect::<Vec<_>>().join(","))
            .unwrap_or_default();
        eprintln!(
            "[player-assets] stage=shape targetPlatform={platform} httpStatus={status} contentType={content_type} topLevelType={} topLevelKeys={keys}",
            asset_value_type(&payload)
        );
        return player_assets_from_payload(puuid, platform, status, &payload);
    }
    unreachable!("asset request has at most two attempts")
}

const ASSET_CHALLENGE_IDS: [i64; 6] = [
    PLAYER_ASSET_CHAMPIONS_ID,
    PLAYER_ASSET_CHAMPION_SKINS_ID,
    PLAYER_ASSET_CHROMA_SKINS_ID,
    PLAYER_ASSET_WARD_SKINS_ID,
    PLAYER_ASSET_SUMMONER_ICONS_ID,
    PLAYER_ASSET_EMOTES_ID,
];

fn asset_diagnostic(
    stage: &str,
    platform: &str,
    status: Option<u16>,
    count: usize,
    matched: usize,
    parsed: usize,
    error: Option<&str>,
) {
    eprintln!(
        "[player-assets] stage={stage} targetPlatform={platform} httpStatus={} challengeCount={count} matchedChallengeCount={matched} parsedAssetCount={parsed} error={}",
        status
            .map(|value| value.to_string())
            .unwrap_or_else(|| "none".to_owned()),
        error.unwrap_or("none")
    );
}

fn player_assets_from_payload(
    puuid: &str,
    platform: &str,
    status: u16,
    payload: &Value,
) -> PlayerAssetSummaryResult {
    let Some(challenges) = player_challenges_from_payload(payload) else {
        asset_diagnostic(
            "parse-shape",
            platform,
            Some(status),
            0,
            0,
            0,
            Some("ASSET_MISSING_PLAYER_CHALLENGES"),
        );
        return player_asset_result(
            puuid,
            platform,
            "unavailable",
            Some("ASSET_MISSING_PLAYER_CHALLENGES"),
        );
    };
    let mut matched = 0;
    let mut parsed = 0;
    for id in ASSET_CHALLENGE_IDS {
        let challenge = challenges
            .iter()
            .find(|value| challenge_id(value) == Some(id));
        let count = challenge.and_then(|value| challenge_count(value, "currentValue"));
        matched += usize::from(challenge.is_some());
        parsed += usize::from(count.is_some());
        eprintln!(
            "[player-assets] asset={id} found={} currentValueType={} parseResult={}",
            challenge.is_some(),
            challenge
                .and_then(|value| challenge_count_value(value, "currentValue"))
                .map(asset_value_type)
                .unwrap_or("missing"),
            count
                .map(|value| value.to_string())
                .unwrap_or_else(|| "invalid-or-missing".to_owned())
        );
    }
    let error = if challenges.is_empty() {
        Some("ASSET_CHALLENGES_EMPTY")
    } else if matched == 0 {
        Some("ASSET_IDS_NOT_FOUND")
    } else if parsed != matched {
        Some("ASSET_VALUE_INVALID")
    } else {
        None
    };
    asset_diagnostic(
        "parse-values",
        platform,
        Some(status),
        challenges.len(),
        matched,
        parsed,
        error,
    );
    if let Some(code) = error {
        return player_asset_result(puuid, platform, "unavailable", Some(code));
    }
    PlayerAssetSummaryResult {
        assets: player_asset_summary_from_challenges(puuid, challenges),
        status: "success",
        error_code: None,
        sgp_server_id: platform.to_owned(),
        fetched_at: Some(now_iso8601()),
    }
}

fn asset_value_type(value: &Value) -> &'static str {
    match value {
        Value::Number(number) if number.is_f64() => "number-f64",
        Value::Number(number) if number.is_i64() => "number-i64",
        Value::Number(_) => "number-u64",
        Value::String(_) => "string",
        Value::Object(_) => "object",
        Value::Array(_) => "array",
        Value::Null => "null",
        Value::Bool(_) => "boolean",
    }
}

fn player_challenges_from_payload(payload: &Value) -> Option<&[Value]> {
    if let Some(challenges) = payload.as_array() {
        return Some(challenges.as_slice());
    }
    let object = payload.as_object()?;
    for key in ["playerChallenges", "challenges"] {
        if let Some(challenges) = object.get(key).and_then(Value::as_array) {
            return Some(challenges.as_slice());
        }
    }
    ["data", "payload", "result", "playerData", "player"]
        .into_iter()
        .filter_map(|key| object.get(key))
        .find_map(player_challenges_from_payload)
}

fn decode_sgp_json_payload_owned(payload: Value) -> Value {
    let Some(json) = payload.get("json").cloned() else {
        return payload;
    };
    match json {
        Value::String(raw) => serde_json::from_str(&raw).unwrap_or(payload),
        Value::Object(_) | Value::Array(_) => json,
        _ => payload,
    }
}

fn sgp_player_asset_url(base_url: &str, puuid: &str) -> String {
    format!(
        "{base_url}/challenges-client/v2/all-player-data/?puuid={}",
        encode_query_component(puuid)
    )
}

fn player_asset_summary_from_challenges(puuid: &str, challenges: &[Value]) -> PlayerAssetSummary {
    let current_value = |id| {
        challenges
            .iter()
            .find(|value| challenge_id(value) == Some(id))
            .and_then(|value| challenge_count(value, "currentValue"))
    };
    PlayerAssetSummary {
        puuid: puuid.to_owned(),
        champions: current_value(PLAYER_ASSET_CHAMPIONS_ID),
        champion_skins: current_value(PLAYER_ASSET_CHAMPION_SKINS_ID),
        chroma_skins: current_value(PLAYER_ASSET_CHROMA_SKINS_ID),
        ward_skins: current_value(PLAYER_ASSET_WARD_SKINS_ID),
        summoner_icons: current_value(PLAYER_ASSET_SUMMONER_ICONS_ID),
        emotes: current_value(PLAYER_ASSET_EMOTES_ID),
    }
}

fn player_asset_summary_has_any(assets: &PlayerAssetSummary) -> bool {
    assets.champions.is_some()
        || assets.champion_skins.is_some()
        || assets.chroma_skins.is_some()
        || assets.ward_skins.is_some()
        || assets.summoner_icons.is_some()
        || assets.emotes.is_some()
}

fn challenge_id(value: &Value) -> Option<i64> {
    ["challengeId", "id"]
        .into_iter()
        .find_map(|field| {
            let id = value.get(field)?;
            id.as_i64()
                .or_else(|| id.as_u64().and_then(|id| i64::try_from(id).ok()))
                .or_else(|| id.as_str()?.trim().parse::<i64>().ok())
        })
        .or_else(|| {
            ["challenge", "challengeInfo", "value"]
                .into_iter()
                .filter_map(|field| value.get(field))
                .find_map(challenge_id)
        })
}

fn challenge_count_value<'a>(value: &'a Value, field: &str) -> Option<&'a Value> {
    if !value.is_object() {
        return Some(value);
    }
    if let Some(raw) = value.get(field) {
        return Some(raw);
    }
    ["challenge", "challengeInfo", "value"]
        .into_iter()
        .filter_map(|key| value.get(key))
        .find_map(|nested| challenge_count_value(nested, field))
}

fn challenge_count(value: &Value, field: &str) -> Option<usize> {
    let value = challenge_count_value(value, field)?;
    if let Some(integer) = value.as_u64() {
        return usize::try_from(integer).ok();
    }
    if let Some(integer) = value.as_i64() {
        return usize::try_from(integer).ok();
    }
    let float = if let Some(string) = value.as_str() {
        if let Ok(integer) = string.trim().parse::<usize>() {
            return Some(integer);
        }
        string.trim().parse::<f64>().ok()?
    } else {
        value.as_f64()?
    };
    // Rust 浮点转整数会执行饱和截断，转换前需先拒绝开区间上界。
    (float.is_finite()
        && float >= 0.0
        && float.fract() == 0.0
        && float < 2_f64.powi(usize::BITS as i32))
    .then(|| float as usize)
}
