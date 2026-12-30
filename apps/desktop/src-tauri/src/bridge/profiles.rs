#[tauri::command]
pub async fn get_player_champion_mastery(
    puuid: String,
) -> Result<Vec<ChampionMasteryEntry>, BridgeError> {
    if !is_resolved_public_puuid(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player champion mastery target".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let path = format!("/lol-champion-mastery/v1/{puuid}/champion-mastery");
    let entries = lcu_get::<Vec<ChampionMasteryEntry>>(&client, &connection, &path).await?;
    Ok(normalize_mastery_entries_all(entries))
}

/// 仅为实时对局卡片读取队列段位数据，避免排位行被
/// 完整资料中无关的资产与成就熟练度查询拖慢。
#[tauri::command]
pub async fn get_player_ranked(
    puuid: String,
    platform_id: Option<String>,
) -> Result<Vec<FriendRankedEntry>, BridgeError> {
    if !is_resolved_public_puuid(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player ranked target".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let ranked = match platform_id.as_deref() {
        Some(platform) => fetch_ranked_for_platform(&client, &connection, &puuid, platform).await?,
        None => fetch_ranked(&client, &connection, &puuid).await?,
    };
    Ok(ranked.into_iter().map(FriendRankedEntry::from).collect())
}

#[tauri::command]
pub async fn get_player_summoner_identity(
    puuid: String,
    platform_id: Option<String>,
) -> Result<PlayerSummonerIdentity, BridgeError> {
    if !is_resolved_public_puuid(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player summoner target".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let target_platform = platform_id
        .as_deref()
        .map(normalize_supported_platform_id)
        .transpose()?;
    let local_platform = current_connection_platform(&connection);
    if target_platform.is_none() || target_platform == local_platform {
        let path = format!("/lol-summoner/v2/summoners/puuid/{puuid}");
        let summoner = lcu_get::<LcuSummoner>(&client, &connection, &path)
            .await
            .ok();
        let summoner = match summoner {
            Some(summoner) if summoner.puuid == puuid => Some(summoner),
            _ => search_lcu_summoner(&client, &connection, &puuid).await.ok().flatten(),
        };
        if let Some(summoner) = summoner.filter(|item| item.puuid == puuid) {
            let mut identity = PlayerSummonerIdentity {
                summoner_level: summoner.summoner_level.map(i64::from),
                profile_icon_id: summoner.profile_icon_id.map(i64::from),
                privacy: normalize_career_privacy(summoner.privacy.as_deref()),
                privacy_source: "lcu",
            };
            if identity.privacy == CareerPrivacy::Unknown {
                if let Some(platform) = target_platform.as_ref().or(local_platform.as_ref()) {
                    if let Ok(profile) = fetch_sgp_summoner_by_puuid(&client, &connection, &puuid, platform).await {
                        identity.summoner_level = identity.summoner_level.or(profile.summoner_level);
                        identity.profile_icon_id = identity.profile_icon_id.or(profile.profile_icon_id);
                        identity.privacy = profile.privacy;
                        identity.privacy_source = "sgp";
                    }
                }
            }
            return Ok(identity);
        }
    }
    let platform = target_platform.or(local_platform).ok_or_else(|| {
        BridgeError::LeagueClientRequest("player platform is unavailable".to_owned())
    })?;
    let profile = fetch_sgp_summoner_by_puuid(&client, &connection, &puuid, &platform).await?;
    Ok(PlayerSummonerIdentity {
        summoner_level: profile.summoner_level,
        profile_icon_id: profile.profile_icon_id,
        privacy: profile.privacy,
        privacy_source: "sgp",
    })
}

#[tauri::command]
pub async fn get_player_profile(
    puuid: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    platform_id: Option<String>,
) -> Result<FriendRankingEntry, BridgeError> {
    if !valid_public_identifier(&puuid)
        || !valid_display_field(&game_name, 64)
        || tag_line
            .as_deref()
            .is_some_and(|value| !valid_display_field(value, 32))
    {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player profile".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let target_platform = platform_id.as_deref().map(normalize_supported_platform_id).transpose()?;
    if let Some(platform) = target_platform.as_deref() {
        if Some(platform) != current_connection_platform(&connection).as_deref() {
            return friend_entry_from_puuid_in_platform(
                &client, &connection, &puuid, platform, "对局玩家",
                Some(game_name), tag_line, profile_icon_id,
            ).await;
        }
    }
    let resolved = search_lcu_summoner(&client, &connection, &puuid)
        .await
        .ok()
        .flatten()
        .filter(|summoner| summoner.puuid == puuid);
    let target_puuid = resolved
        .as_ref()
        .map(|summoner| summoner.puuid.as_str())
        .unwrap_or(puuid.as_str());
    let (ranked, ranked_status) = match fetch_ranked(&client, &connection, target_puuid).await {
        Ok(entries) => (entries.into_iter().map(FriendRankedEntry::from).collect(), Some("success")),
        Err(_) => (Vec::new(), Some("error")),
    };
    // 数据补全绝不能从当前连接凭空推断目标大区平台。
    let platform_id = target_platform;
    let (assets, champion_mastery) = fetch_player_collections(
        &client,
        &connection,
        resolved.as_ref().and_then(|summoner| summoner.summoner_id),
        target_puuid,
        false,
    )
    .await;
    Ok(FriendRankingEntry {
        summoner_level: resolved.as_ref().and_then(|summoner| summoner.summoner_level),
        id: target_puuid.to_owned(),
        game_name: resolved
            .as_ref()
            .map(normalized_summoner_name)
            .filter(|name| !name.trim().is_empty())
            .unwrap_or(game_name),
        tag_line: resolved
            .as_ref()
            .and_then(|summoner| summoner.tag_line.clone())
            .or(tag_line),
        profile_icon_id: resolved
            .as_ref()
            .and_then(|summoner| summoner.profile_icon_id.map(i64::from))
            .or(profile_icon_id),
        region: platform_id
            .as_deref()
            .map(platform_display_name),
        platform_id,
        availability: String::new(),
        game_status: "对局玩家".to_owned(),
        is_current_user: false,
        privacy: resolved
            .as_ref()
            .map(|summoner| normalize_career_privacy(summoner.privacy.as_deref()))
            .unwrap_or(CareerPrivacy::Unknown),
        privacy_source: resolved.as_ref().map(|_| "lcu"),
        ranked,
        ranked_status,
        match_history_available: None,
        assets,
        champion_mastery,
        hero_ranking_candidates: None,
        hero_ranking: None,
    })
}

#[tauri::command]
pub async fn get_player_asset_summary(
    puuid: String,
    sgp_server_id: String,
    force_refresh: Option<bool>,
) -> Result<PlayerAssetSummaryResult, BridgeError> {
    if !valid_public_identifier(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player asset request".to_owned(),
        ));
    }
    let platform = match normalize_supported_platform_id(&sgp_server_id) {
        Ok(platform) => platform,
        Err(_) => {
            asset_diagnostic("platform", "unknown", None, 0, 0, 0, Some("PLAYER_PLATFORM_UNKNOWN"));
            return Ok(player_asset_result(&puuid, "", "unavailable", Some("PLAYER_PLATFORM_UNKNOWN")));
        }
    };
    let cache_key = player_asset_cache_key(&platform, &puuid);
    if !force_refresh.unwrap_or(false) {
        if let Some(cached) = PLAYER_ASSET_CACHE
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
            .ok()
            .and_then(|cache| cache.get(&cache_key).cloned())
            .filter(|cached| cached.cached_at.elapsed() < PLAYER_ASSET_CACHE_TTL)
        {
            return Ok(cached.result);
        }
    }

    let result = if let Some(connection) = find_lcu_connection() {
        let client = lcu_client()?;
        fetch_sgp_player_asset_summary(&client, &connection, &puuid, &platform).await
    } else {
        asset_diagnostic("connection", &platform, None, 0, 0, 0, Some("ASSET_TOKEN_UNAVAILABLE"));
        player_asset_result(&puuid, &platform, "error", Some("ASSET_TOKEN_UNAVAILABLE"))
    };
    // 仅成功的快照才足够稳定以供缓存；特别是仍在轮换中的令牌
    // 或瞬时 SGP 响应封包不匹配，绝不能导致好友资产在接下来的
    // 十五分钟内一直显示为不可用。
    if result.status == "success" && player_asset_summary_has_any(&result.assets) {
        if let Ok(mut cache) = PLAYER_ASSET_CACHE
            .get_or_init(|| Mutex::new(HashMap::new()))
            .lock()
        {
            cache.insert(
                cache_key,
                CachedPlayerAssetSummary {
                    result: result.clone(),
                    cached_at: Instant::now(),
                },
            );
        }
    } else if let Ok(mut cache) = PLAYER_ASSET_CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
        cache.remove(&cache_key);
    }
    Ok(result)
}

fn player_asset_cache_key(sgp_server_id: &str, puuid: &str) -> String {
    format!(
        "player-assets:{}:{}",
        sgp_server_id.to_ascii_uppercase(),
        puuid
    )
}

fn empty_player_asset_summary(puuid: &str) -> PlayerAssetSummary {
    PlayerAssetSummary {
        puuid: puuid.to_owned(),
        champions: None,
        champion_skins: None,
        chroma_skins: None,
        ward_skins: None,
        summoner_icons: None,
        emotes: None,
    }
}

fn player_asset_result(
    puuid: &str,
    sgp_server_id: &str,
    status: &'static str,
    error_code: Option<&'static str>,
) -> PlayerAssetSummaryResult {
    PlayerAssetSummaryResult {
        assets: empty_player_asset_summary(puuid),
        status,
        error_code,
        sgp_server_id: sgp_server_id.to_owned(),
        fetched_at: None,
    }
}


#[cfg(test)]
mod player_asset_tests {
    use super::*;
    use serde_json::json;

    #[tokio::test]
    async fn unknown_platform_returns_typed_error_before_lcu_or_sgp() {
        let result = get_player_asset_summary("target".to_owned(), "".to_owned(), Some(true)).await.unwrap();
        assert_eq!(result.error_code, Some("PLAYER_PLATFORM_UNKNOWN"));
        assert_eq!(result.status, "unavailable");
        assert!(!player_asset_summary_has_any(&result.assets));
    }

    #[test]
    fn accepts_real_number_shape_for_all_six_assets() {
        let payload: Value = serde_json::from_str(r#"{"playerChallenges":[
            {"id":505001,"currentValue":168.0},{"id":510001,"currentValue":241.0},
            {"id":510011,"currentValue":73.0},{"id":504003,"currentValue":21.0},
            {"id":504002,"currentValue":312.0},{"id":504004,"currentValue":154.0}
        ]}"#).unwrap();
        let result = player_assets_from_payload("target", "HN1", 200, &payload);
        assert_eq!(result.status, "success");
        let assets = result.assets;
        assert_eq!([assets.champions, assets.champion_skins, assets.chroma_skins,
            assets.ward_skins, assets.summoner_icons, assets.emotes],
            [Some(168), Some(241), Some(73), Some(21), Some(312), Some(154)]);
    }

    #[test]
    fn counts_accept_integer_float_string_and_verified_wrappers() {
        for value in [json!(241), json!(241.0), json!("241"), json!("241.0"),
            json!({"value":241}), json!({"challenge":{"currentValue":241}}),
            json!({"challengeInfo":{"currentValue":241}})] {
            assert_eq!(challenge_count(&value, "currentValue"), Some(241));
        }
        for value in [json!(12.5), json!("12.5"), json!(-1), json!("-1"),
            json!("NaN"), json!("inf"), json!("18446744073709551616"), json!(true), Value::Null] {
            assert_eq!(challenge_count(&value, "currentValue"), None);
        }
        assert_eq!(challenge_id(&json!({"id":505001.0})), None);
        assert_eq!(challenge_count(&json!(0.0), "currentValue"), Some(0));
        assert_eq!(challenge_count(&json!(usize::MAX), "currentValue"), Some(usize::MAX));
    }

    #[test]
    fn diagnostics_distinguish_shape_empty_ids_and_invalid_values() {
        for (payload, expected) in [
            (json!({}), "ASSET_MISSING_PLAYER_CHALLENGES"),
            (json!({"playerChallenges":[]}), "ASSET_CHALLENGES_EMPTY"),
            (json!({"playerChallenges":[{"id":1,"currentValue":2}]}), "ASSET_IDS_NOT_FOUND"),
            (json!({"playerChallenges":[{"id":510001,"currentValue":12.5}]}), "ASSET_VALUE_INVALID"),
        ] {
            assert_eq!(player_assets_from_payload("target", "HN1", 200, &payload).error_code, Some(expected));
        }
        assert_ne!(player_asset_cache_key("HN1", "target"), player_asset_cache_key("BGP2", "target"));
        assert_ne!(player_asset_cache_key("HN1", "Target"), player_asset_cache_key("HN1", "target"));
    }

    #[test]
    fn reads_wrapped_player_challenges_and_string_values() {
        let payload = json!({
            "data": {
                "playerChallenges": [
                    { "id": "505001", "currentValue": "168" },
                    { "challengeId": 510001, "currentValue": 902 }
                ]
            }
        });

        let challenges = player_challenges_from_payload(&payload).expect("wrapped challenges");
        let summary = player_asset_summary_from_challenges("player-puuid", challenges);
        assert_eq!(summary.champions, Some(168));
        assert_eq!(summary.champion_skins, Some(902));
    }

    #[test]
    fn reads_root_array_and_nested_challenge_values() {
        let payload = json!([
            { "challenge": { "id": "505001" }, "currentValue": "241" },
            { "challengeInfo": { "challengeId": 510001 }, "currentValue": 840 },
            { "id": 510011, "value": { "currentValue": "762" } }
        ]);

        let challenges = player_challenges_from_payload(&payload).expect("root challenges");
        let summary = player_asset_summary_from_challenges("player-puuid", challenges);
        assert_eq!(summary.champions, Some(241));
        assert_eq!(summary.champion_skins, Some(840));
        assert_eq!(summary.chroma_skins, Some(762));
        assert!(player_asset_summary_has_any(&summary));
    }

    #[test]
    fn empty_asset_summary_is_not_verified_data() {
        assert!(!player_asset_summary_has_any(&empty_player_asset_summary("player-puuid")));
    }

    #[test]
    fn decodes_sgp_json_string_envelope_before_reading_challenges() {
        let payload = decode_sgp_json_payload_owned(serde_json::json!({
            "json": "{\"playerChallenges\":[{\"id\":\"505001\",\"currentValue\":241}]}"
        }));
        let challenges = player_challenges_from_payload(&payload).expect("json envelope");
        let summary = player_asset_summary_from_challenges("player-puuid", challenges);
        assert_eq!(summary.champions, Some(241));
    }
}

#[tauri::command]
pub async fn search_player_profile(
    state: tauri::State<'_, WeGameSessionState>,
    query: String,
    region: Option<String>,
) -> Result<FriendRankingEntry, BridgeError> {
    let query = query.trim();
    if !valid_display_field(query, 128)
        || region
            .as_deref()
            .is_some_and(|value| !valid_display_field(value, 32))
    {
        return Err(BridgeError::LeagueClientRequest(
            "invalid summoner search".to_owned(),
        ));
    }
    let normalized_query = normalize_summoner_query(query);
    let query = normalized_query.as_str();
    let connection = find_lcu_connection();
    let has_lcu_connection = connection.is_some();
    let current_platform = connection.as_ref().and_then(current_connection_platform);
    let requested_wegame_area = match region.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() && !matches!(value, "当前大区" | "艾欧尼亚（当前）") => {
            wegame_area_id(None, Some(value))
        }
        Some("当前大区") | Some("艾欧尼亚（当前）") => {
            current_platform
                .as_deref()
                .and_then(|platform| wegame_area_id(Some(platform), None))
        }
        _ => wegame_area_id(current_platform.as_deref(), None),
    };

    if let Some(connection) = connection {
        let client = lcu_client()?;
        if let Ok(selected_platform) = resolve_search_platform(region.as_deref(), &connection) {
            let is_current_region = Some(selected_platform.as_str()) == current_platform.as_deref();

            if is_current_region {
                if let Ok(current) = lcu_get::<LcuSummoner>(
                    &client,
                    &connection,
                    "/lol-summoner/v1/current-summoner",
                )
                .await
                {
                    let current_name = normalized_summoner_name(&current);
                    if query_matches_profile(
                        query,
                        &current.puuid,
                        &current_name,
                        current.tag_line.as_deref(),
                    ) {
                        return friend_entry_from_summoner(
                            &client,
                            &connection,
                            current,
                            true,
                            "当前账号",
                        )
                        .await;
                    }
                }

                if let Ok(friends) = fetch_friend_profiles(&client, &connection).await {
                    if let Some(friend) = friends.into_iter().find(|friend| {
                        query_matches_profile(
                            query,
                            &friend.id,
                            &friend.game_name,
                            friend.tag_line.as_deref(),
                        )
                    }) {
                        return friend_entry_from_profile(&client, &connection, friend, "League 好友")
                            .await;
                    }
                }

                if let Some(summoner) = search_lcu_summoner(&client, &connection, query).await? {
                    return friend_entry_from_summoner(
                        &client,
                        &connection,
                        summoner,
                        false,
                        "搜索结果",
                    )
                    .await;
                }
            } else {
                if valid_public_identifier(query) {
                    return friend_entry_from_puuid_in_platform(
                        &client,
                        &connection,
                        query,
                        &selected_platform,
                        "搜索结果",
                        None,
                        None,
                        None,
                    )
                    .await;
                }

                if let Some((name, tag)) = split_riot_id(query) {
                    let riot_id = format!("{name}#{tag}");
                    if let Some(summoner) =
                        search_lcu_summoner(&client, &connection, &riot_id).await?
                    {
                        return friend_entry_from_puuid_in_platform(
                            &client,
                            &connection,
                            &summoner.puuid,
                            &selected_platform,
                            "搜索结果",
                            Some(normalized_summoner_name(&summoner)),
                            summoner.tag_line,
                            summoner.profile_icon_id.map(i64::from),
                        )
                        .await;
                    }
                }
            }
        }
    }

    if let Ok(Some(profile)) = search_wegame_profile(&state, query, requested_wegame_area).await {
        return Ok(friend_entry_from_wegame_profile(profile));
    }

    if !has_lcu_connection {
        return Err(BridgeError::LeagueClientRequest(
            "WeGame 本地会话不可用；请保持 WeGame 登录并重试".to_owned(),
        ));
    }
    Err(BridgeError::LeagueClientRequest(
        "没有找到匹配的召唤师；请使用完整的 Riot ID（名称#标语）".to_owned(),
    ))
}

fn friend_entry_from_wegame_profile(profile: WeGameProfile) -> FriendRankingEntry {
    let platform_id = wegame_platform_id(profile.area_id).map(str::to_owned);
    let region = Some(
        wegame_area_name(profile.area_id)
            .to_owned(),
    );
    FriendRankingEntry {
        summoner_level: None,
        id: format!("wegame-{}", uuid::Uuid::new_v4().simple()),
        game_name: profile.game_name,
        tag_line: profile.tag_line,
        profile_icon_id: profile.profile_icon_id,
        region,
        platform_id,
        availability: "available".to_owned(),
        game_status: "WeGame · 本地会话".to_owned(),
        is_current_user: false,
        privacy: CareerPrivacy::Unknown,
        privacy_source: None,
        ranked: Vec::new(),
        ranked_status: None,
        match_history_available: Some(false),
        assets: None,
        champion_mastery: None,
        hero_ranking_candidates: Some(profile.hero_ranking_candidates),
        hero_ranking: None,
    }
}

async fn search_lcu_summoner(
    client: &Client,
    connection: &LcuConnection,
    query: &str,
) -> Result<Option<LcuSummoner>, BridgeError> {
    let normalized_query = normalize_summoner_query(query);
    let query = normalized_query.as_str();
    let mut candidates = Vec::new();
    if valid_public_identifier(query) {
        candidates.push(format!("/lol-summoner/v1/summoners/puuid/{query}"));
    }
    if let Some((name, tag)) = split_riot_id(query) {
        candidates.push(format!(
            "/lol-summoner/v1/summoners?name={}",
            encode_query_component(&format!("{name}#{tag}")),
        ));
        candidates.push(format!(
            "/lol-summoner/v1/summoners?name={}",
            encode_query_component(name),
        ));
    } else {
        candidates.push(format!(
            "/lol-summoner/v1/summoners?name={}",
            encode_query_component(query),
        ));
    }

    for path in candidates {
        if let Ok(summoner) = lcu_get::<LcuSummoner>(client, connection, &path).await {
            if !summoner.puuid.is_empty() {
                return Ok(Some(summoner));
            }
        }
    }
    Ok(None)
}

async fn friend_entry_from_puuid_in_platform(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    platform_id: &str,
    game_status: &str,
    fallback_name: Option<String>,
    fallback_tag_line: Option<String>,
    fallback_profile_icon_id: Option<i64>,
) -> Result<FriendRankingEntry, BridgeError> {
    let profile = match fetch_sgp_summoner_by_puuid(client, connection, puuid, platform_id).await {
        Ok(profile) => Some(profile),
        Err(error) if fallback_name.is_none() => return Err(error),
        Err(_) => None,
    };
    let game_name = profile
        .as_ref()
        .and_then(|item| item.game_name.clone())
        .or(fallback_name)
        .unwrap_or_else(|| puuid.to_owned());
    let tag_line = profile
        .as_ref()
        .and_then(|item| item.tag_line.clone())
        .or(fallback_tag_line);
    let profile_icon_id = profile
        .as_ref()
        .and_then(|item| item.profile_icon_id)
        .or(fallback_profile_icon_id);
    let (ranked, ranked_status) = match fetch_ranked_for_platform(client, connection, puuid, platform_id).await {
        Ok(entries) => (entries.into_iter().map(FriendRankedEntry::from).collect(), Some("success")),
        Err(_) => (Vec::new(), Some("error")),
    };
    Ok(FriendRankingEntry {
        summoner_level: profile.as_ref().and_then(|item| item.summoner_level).and_then(|level| u32::try_from(level).ok()),
        id: puuid.to_owned(),
        game_name,
        tag_line,
        profile_icon_id,
        region: Some(platform_display_name(platform_id)),
        platform_id: Some(platform_id.to_ascii_uppercase()),
        availability: String::new(),
        game_status: format!("{} · {game_status}", platform_display_name(platform_id)),
        is_current_user: false,
        privacy: profile
            .as_ref()
            .map(|item| item.privacy)
            .unwrap_or(CareerPrivacy::Unknown),
        privacy_source: profile.as_ref().map(|_| "sgp"),
        ranked,
        ranked_status,
        match_history_available: None,
        assets: None,
        champion_mastery: None,
        hero_ranking_candidates: None,
        hero_ranking: None,
    })
}

async fn friend_entry_from_profile(
    client: &Client,
    connection: &LcuConnection,
    profile: FriendProfile,
    default_status: &str,
) -> Result<FriendRankingEntry, BridgeError> {
    let ranked = fetch_ranked(client, connection, &profile.id)
        .await
        .unwrap_or_default()
        .into_iter()
        .map(FriendRankedEntry::from)
        .collect();
    let platform_id = current_connection_platform(connection);
    let (assets, champion_mastery) = fetch_player_collections(
        client,
        connection,
        profile.summoner_id,
        &profile.id,
        profile.is_current_user,
    )
    .await;
    Ok(FriendRankingEntry {
        summoner_level: None,
        id: profile.id,
        game_name: profile.game_name,
        tag_line: profile.tag_line,
        profile_icon_id: profile.profile_icon_id,
        region: platform_id
            .as_deref()
            .map(platform_display_name)
            .or_else(|| connection.region.clone()),
        platform_id,
        availability: profile.availability,
        game_status: if profile.game_status.is_empty() {
            default_status.to_owned()
        } else {
            profile.game_status
        },
        is_current_user: profile.is_current_user,
        privacy: CareerPrivacy::Unknown,
        privacy_source: None,
        ranked,
        ranked_status: None,
        match_history_available: None,
        assets,
        champion_mastery,
        hero_ranking_candidates: None,
        hero_ranking: None,
    })
}

async fn friend_entry_from_summoner(
    client: &Client,
    connection: &LcuConnection,
    summoner: LcuSummoner,
    is_current_user: bool,
    game_status: &str,
) -> Result<FriendRankingEntry, BridgeError> {
    let ranked = fetch_ranked(client, connection, &summoner.puuid)
        .await
        .unwrap_or_default()
        .into_iter()
        .map(FriendRankedEntry::from)
        .collect();
    let platform_id = current_connection_platform(connection);
    let (assets, champion_mastery) = fetch_player_collections(
        client,
        connection,
        summoner.summoner_id,
        &summoner.puuid,
        is_current_user,
    )
    .await;
    Ok(FriendRankingEntry {
        summoner_level: summoner.summoner_level,
        id: summoner.puuid.clone(),
        game_name: normalized_summoner_name(&summoner),
        tag_line: summoner.tag_line,
        profile_icon_id: summoner.profile_icon_id.map(i64::from),
        region: platform_id
            .as_deref()
            .map(platform_display_name)
            .or_else(|| connection.region.clone()),
        platform_id,
        availability: String::new(),
        game_status: game_status.to_owned(),
        is_current_user,
        privacy: normalize_career_privacy(summoner.privacy.as_deref()),
        privacy_source: Some("lcu"),
        ranked,
        ranked_status: None,
        match_history_available: None,
        assets,
        champion_mastery,
        hero_ranking_candidates: None,
        hero_ranking: None,
    })
}

async fn fetch_player_collections(
    client: &Client,
    connection: &LcuConnection,
    summoner_id: Option<i64>,
    puuid: &str,
    allow_current_account_fallbacks: bool,
) -> (Option<AccountAssets>, Option<ChampionMasterySummary>) {
    // LCU 背包接口仅限当前账号作用域：绝不用于查询好友，也绝不把
    // 当前账号的回退数据套用到其他 PUUID；公开资产应改用上方的
    // SGP Challenges 命令。
    let assets = if allow_current_account_fallbacks {
        fetch_account_assets(client, connection, summoner_id, puuid, true)
            .await
            .into_option()
    } else {
        None
    };
    let champion_mastery = fetch_champion_mastery_summary(client, connection, puuid, 8)
        .await
        .ok()
        .and_then(ChampionMasterySummary::into_option);
    (assets, champion_mastery)
}

impl From<RankedEntry> for FriendRankedEntry {
    fn from(entry: RankedEntry) -> Self {
        Self {
            queue: entry.queue,
            tier: entry.tier,
            division: entry.division,
            league_points: entry.league_points,
            wins: entry.wins,
            losses: Some(entry.losses),
        }
    }
}

fn mark_systemic_missing_losses(entries: &mut [FriendRankingEntry]) {
    for queue in ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"] {
        let ranked_count = entries
            .iter()
            .flat_map(|friend| friend.ranked.iter())
            .filter(|ranked| ranked.queue == queue)
            .count();
        let zero_loss_count = entries
            .iter()
            .flat_map(|friend| friend.ranked.iter())
            .filter(|ranked| ranked.queue == queue && ranked.losses == Some(0) && ranked.wins > 0)
            .count();
        let has_systemic_placeholder =
            ranked_count >= 5 && zero_loss_count.saturating_mul(2) > ranked_count;
        if !has_systemic_placeholder {
            continue;
        }
        for ranked in entries
            .iter_mut()
            .flat_map(|friend| friend.ranked.iter_mut())
            .filter(|ranked| ranked.queue == queue && ranked.losses == Some(0) && ranked.wins > 0)
        {
            ranked.losses = None;
        }
    }
}
