#[derive(Clone)]
struct StaticGameDataCache {
    connection_identity: String,
    game_version: Option<String>,
    locale: Option<String>,
    perks: Vec<PerkMetadata>,
    items: Vec<Value>,
    augments: Vec<Value>,
    spells: Vec<Value>,
    champions: Vec<ChampionMetadata>,
    queues: Vec<Value>,
    maps: Vec<Value>,
    map_assets: std::collections::HashMap<String, String>,
    perk_styles: Vec<Value>,
    game_mode_mutators: Vec<Value>,
}

static STATIC_GAME_DATA_CACHE: OnceLock<tokio::sync::Mutex<Option<StaticGameDataCache>>> =
    OnceLock::new();

fn static_game_data_cache() -> &'static tokio::sync::Mutex<Option<StaticGameDataCache>> {
    STATIC_GAME_DATA_CACHE.get_or_init(|| tokio::sync::Mutex::new(None))
}

async fn static_game_data(
    client: &Client,
    connection: &LcuConnection,
    requested_game_version: Option<&str>,
) -> StaticGameDataCache {
    let identity = connection_identity(connection);
    let game_version = match requested_game_version
        .map(str::trim)
        .filter(|version| !version.is_empty())
        .map(ToOwned::to_owned)
    {
        Some(version) => Some(version),
        None => lcu_get::<Value>(client, connection, "/lol-patch/v1/game-version")
            .await
            .ok()
            .and_then(game_version_from_value),
    };
    let locale = lcu_get::<Value>(client, connection, "/riotclient/region-locale")
        .await.ok().and_then(|value| value.get("locale").and_then(Value::as_str).map(|locale| locale.replace('-', "_").to_lowercase()));
    let mut cache = static_game_data_cache().lock().await;
    if let Some(cached) = cache.as_ref().filter(|cached| {
        cached.connection_identity == identity && cached.game_version == game_version && cached.locale == locale
    }) {
        return cached.clone();
    }
    // 静态元数据按会话作用域缓存；集中加载一次可避免
    // 对局详情、快照与队列消费方在每场对局中重复读取
    // 相同的 LCU JSON 文件。
    let (perks, items, augments, spells, champions, queues, maps, perk_styles, game_mode_mutators, map_assets) = tokio::join!(
        lcu_get::<Vec<PerkMetadata>>(client, connection, "/lol-game-data/assets/v1/perks.json"),
        lcu_get::<Vec<Value>>(client, connection, "/lol-game-data/assets/v1/items.json"),
        lcu_get::<Vec<Value>>(
            client,
            connection,
            "/lol-game-data/assets/v1/cherry-augments.json"
        ),
        lcu_get::<Vec<Value>>(
            client,
            connection,
            "/lol-game-data/assets/v1/summoner-spells.json"
        ),
        lcu_get::<Vec<ChampionMetadata>>(
            client,
            connection,
            "/lol-game-data/assets/v1/champion-summary.json"
        ),
        lcu_get::<Vec<Value>>(client, connection, "/lol-game-data/assets/v1/queues.json"),
        lcu_get::<Vec<Value>>(client, connection, "/lol-game-data/assets/v1/maps.json"),
        lcu_get::<Value>(
            client,
            connection,
            "/lol-game-data/assets/v1/perkstyles.json"
        ),
        lcu_get::<Vec<Value>>(
            client,
            connection,
            "/lol-game-data/assets/v1/game-mode-mutators.json"
        ),
        lcu_get::<Value>(client, connection, "/lol-game-data/assets/v1/map-assets/map-assets.json"),
    );
    let next = StaticGameDataCache {
        connection_identity: identity,
        game_version,
        locale,
        perks: perks.unwrap_or_default(),
        items: items.unwrap_or_default(),
        augments: augments.unwrap_or_default(),
        spells: spells.unwrap_or_default(),
        champions: champions.unwrap_or_default(),
        queues: queues.unwrap_or_default(),
        maps: maps.unwrap_or_default(),
        map_assets: map_assets.ok().map(normalize_map_assets).unwrap_or_default(),
        perk_styles: perk_styles
            .ok()
            .map(normalize_perk_styles)
            .unwrap_or_default(),
        game_mode_mutators: game_mode_mutators.unwrap_or_default(),
    };
    let result = next.clone();
    *cache = Some(next);
    result
}

// LCU map-assets 以地图 ID 为键，每张地图下可包含多个游戏模式。
fn normalize_map_assets(value: Value) -> std::collections::HashMap<String, String> {
    let mut result = std::collections::HashMap::new();
    if let Some(maps) = value.as_object() {
        for (map_id, entries) in maps {
            if map_id.parse::<i64>().is_err() { continue; }
            for entry in entries.as_array().into_iter().flatten() {
                if let (Some(mode), Some(uri)) = (
                    entry.get("gameMode").and_then(Value::as_str),
                    map_asset_uri(entry, "game-select-icon-hover"),
                ) {
                    result.entry(format!("{map_id}_{}", mode.to_uppercase())).or_insert(uri);
                }
            }
        }
    }
    result
}

fn normalize_perk_styles(value: Value) -> Vec<Value> {
    match value {
        Value::Array(entries) => entries,
        Value::Object(mut wrapper) => wrapper
            .remove("styles")
            .and_then(|entries| entries.as_array().cloned())
            .unwrap_or_default(),
        _ => Vec::new(),
    }
}

#[tauri::command]
pub async fn get_game_data_registry() -> Result<GameDataRegistry, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let static_data = static_game_data(&client, &connection, None).await;
    let mut collection_locales = std::collections::HashMap::new();
    let mut entry_metadata = std::collections::HashMap::new();
    for (key, values) in [
        ("champions", serde_json::to_value(&static_data.champions).unwrap_or_default()),
        ("items", serde_json::to_value(&static_data.items).unwrap_or_default()),
        ("perks", serde_json::to_value(&static_data.perks).unwrap_or_default()),
        ("perkStyles", serde_json::to_value(&static_data.perk_styles).unwrap_or_default()),
        ("summonerSpells", serde_json::to_value(&static_data.spells).unwrap_or_default()),
        ("augments", serde_json::to_value(&static_data.augments).unwrap_or_default()),
        ("queues", serde_json::to_value(&static_data.queues).unwrap_or_default()),
        ("maps", serde_json::to_value(&static_data.maps).unwrap_or_default()),
        ("gameModeMutators", serde_json::to_value(&static_data.game_mode_mutators).unwrap_or_default()),
    ] {
        if let Some(locale) = &static_data.locale { collection_locales.insert(key.to_owned(), locale.clone()); }
        let origins = values.as_array().into_iter().flatten().filter_map(|entry| {
            let id = entry.get("id")?.as_i64()?;
            let locale = actual_entry_locale(entry, static_data.locale.as_deref());
            Some((id, serde_json::json!({"source":"lcu", "locale":locale, "version":static_data.game_version})))
        }).collect();
        entry_metadata.insert(key.to_owned(), origins);
    }
    Ok(GameDataRegistry {
        map_assets: static_data.map_assets,
        locale: static_data.locale,
        collection_locales,
        entry_metadata,
        version: static_data.game_version,
        champions: static_data.champions,
        items: static_data.items,
        perks: static_data.perks,
        perk_styles: static_data.perk_styles,
        summoner_spells: static_data.spells,
        augments: static_data.augments,
        queues: static_data.queues,
        maps: static_data.maps,
        game_mode_mutators: static_data.game_mode_mutators,
    })
}

// 客户端语言环境决定路径归属，未翻译条目会单独标注。
fn actual_entry_locale(entry: &Value, client_locale: Option<&str>) -> Option<String> {
    let locale = client_locale?;
    if locale == "zh_cn" {
        let name = entry.get("name").or_else(|| entry.get("nameTRA")).and_then(Value::as_str).unwrap_or("");
        let description = ["longDesc", "description", "shortDesc", "tooltip"].into_iter()
            .filter_map(|field| entry.get(field).and_then(Value::as_str)).find(|text| !text.is_empty()).unwrap_or("");
        let is_english = |text: &str| {
            let mut in_tag = false;
            let visible: String = text.chars().filter(|c| match c {
                '<' => { in_tag = true; false },
                '>' => { in_tag = false; false },
                _ => !in_tag,
            }).collect();
            visible.chars().any(|c| c.is_ascii_alphabetic()) && !visible.chars().any(|c| ('\u{3400}'..='\u{9fff}').contains(&c))
        };
        if is_english(name) || is_english(description) { return Some("default".to_owned()); }
    }
    Some(if locale == "en_us" { "default" } else { locale }.to_owned())
}

fn game_version_from_value(value: Value) -> Option<String> {
    match value {
        Value::String(version) => Some(version),
        Value::Object(object) => ["gameVersion", "version", "patchline"]
            .into_iter()
            .find_map(|key| {
                object
                    .get(key)
                    .and_then(Value::as_str)
                    .map(ToOwned::to_owned)
            }),
        _ => None,
    }
}

#[cfg(test)]
mod static_game_data_tests {
    use super::*;

    #[test]
    fn map_assets_use_map_and_mode_without_guessing_paths() {
        let lookup = normalize_map_assets(serde_json::json!({
            "11": [
                {"gameMode":"CLASSIC", "assets":{"game-select-icon-hover":"official/SR.png"}},
                {"gameMode":"URF", "assets":{"game-select-icon-hover":"official/URF.png"}}
            ],
            "12": [{"gameMode":"KIWI", "assets":{"game-select-icon-hover":"official/KIWI.png"}}],
            "30": [{"gameMode":"CHERRY", "assets":{"game-select-icon-hover":"official/Arena.png"}}],
            "": []
        }));
        assert_eq!(lookup.get("11_CLASSIC").map(String::as_str), Some("official/SR.png"));
        assert_eq!(lookup.get("11_URF").map(String::as_str), Some("official/URF.png"));
        assert_eq!(lookup.get("12_KIWI").map(String::as_str), Some("official/KIWI.png"));
        assert_eq!(lookup.get("30_CHERRY").map(String::as_str), Some("official/Arena.png"));
        assert_eq!(lookup.len(), 4);
    }

    #[test]
    fn queue_registry_merges_runtime_and_preserves_policy_fields() {
        let registry = merge_queue_registry(
            &[serde_json::json!({"id":420,"name":"客户端名称","gameSelectPriority":20,"isLimitedTimeQueue":true})],
            &[serde_json::json!({"id":420,"mapId":11,"gameMode":"CLASSIC","isEnabled":false,"isVisible":false,
                "isCustom":false,"queueAvailability":"PlatformDisabled","gameSelectCategory":"kPvP","gameSelectModeGroup":"kSummonersRift"})],
        );
        let metadata = queue_metadata_from_value(&registry[0], &[], "lcu").unwrap();
        let serialized = serde_json::to_value(metadata).unwrap();
        assert_eq!(serialized["name"], "客户端名称");
        assert_eq!(serialized["isEnabled"], false);
        assert_eq!(serialized["isVisible"], false);
        assert_eq!(serialized["isCustom"], false);
        assert_eq!(serialized["isLimitedTimeQueue"], true);
        assert_eq!(serialized["queueAvailability"], "PlatformDisabled");
        assert_eq!(serialized["gameSelectPriority"], 20);
        assert_eq!(serialized["gameSelectCategory"], "kPvP");
        assert_eq!(serialized["gameSelectModeGroup"], "kSummonersRift");
        assert_eq!(serialized["mapId"], 11);
        assert_eq!(serialized["gameMode"], "CLASSIC");
    }

    #[test]
    fn locale_tracks_actual_visible_entry_text() {
        assert_eq!(actual_entry_locale(&serde_json::json!({"name":"时光之杖","description":"<stats>法术强度</stats>"}), Some("zh_cn")), Some("zh_cn".to_owned()));
        assert_eq!(actual_entry_locale(&serde_json::json!({"name":"Rod of Ages","description":"Health"}), Some("zh_cn")), Some("default".to_owned()));
        assert_eq!(actual_entry_locale(&serde_json::json!({"name":"中文","description":"<mainText><stats></stats></mainText>"}), Some("zh_cn")), Some("zh_cn".to_owned()));
        assert_eq!(actual_entry_locale(&serde_json::json!({"name":"中文"}), None), None);
    }

    #[test]
    fn reads_game_version_from_lcu_string_response() {
        assert_eq!(
            game_version_from_value(Value::String("15.19.1".to_owned())),
            Some("15.19.1".to_owned())
        );
    }

    #[test]
    fn reads_game_version_from_lcu_object_response() {
        assert_eq!(
            game_version_from_value(serde_json::json!({ "version": "15.19.1" })),
            Some("15.19.1".to_owned())
        );
    }

    #[test]
    fn ignores_unusable_game_version_response() {
        assert_eq!(
            game_version_from_value(serde_json::json!({ "patch": 15 })),
            None
        );
    }

    #[test]
    fn preserves_perk_style_wrapper_and_champion_summary_fields() {
        let style = serde_json::json!({"id":8000,"name":"Precision","slots":[{"perks":[8005]}]});
        assert_eq!(
            normalize_perk_styles(serde_json::json!({"schemaVersion":2,"styles":[style.clone()]})),
            vec![style.clone()]
        );
        assert_eq!(
            normalize_perk_styles(serde_json::json!([style.clone()])),
            vec![style]
        );
        let raw = serde_json::json!({"id":64,"name":"Lee Sin","alias":"LeeSin","squarePortraitPath":"/icon.png","roles":["fighter"]});
        let champion: ChampionMetadata = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(serde_json::to_value(champion).unwrap(), raw);
    }

    #[test]
    fn match_detail_source_follows_target_platform() {
        assert!(prefer_sgp_match_detail(None, Some("HN10"), Some("HN1")));
        assert!(prefer_sgp_match_detail(Some("sgp"), Some("HN1"), Some("HN1")));
        assert!(!prefer_sgp_match_detail(Some("lcu"), Some("HN1"), Some("HN1")));
    }
}

#[tauri::command]
pub async fn get_queue_metadata() -> Result<Vec<QueueMetadata>, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let static_data = static_game_data(&client, &connection, None).await;
    // queues.json 提供本地化展示信息，而 game-queues 提供
    // 当前地图/模式与可用状态；保留两者的完整并集作为注册表。
    let runtime_queues = lcu_get::<Vec<Value>>(&client, &connection, "/lol-game-queues/v1/queues")
        .await.unwrap_or_default();
    Ok(merge_queue_registry(&static_data.queues, &runtime_queues)
        .iter()
        .filter_map(|queue| {
            let mut metadata = queue_metadata_from_value(queue, &static_data.maps, "lcu")?;
            if let (Some(map_id), Some(mode)) = (metadata.map_id, metadata.game_mode.as_deref()) {
                metadata.map_icon_uri = static_data.map_assets.get(&format!("{map_id}_{mode}")).cloned()
                    .or(metadata.map_icon_uri);
            }
            Some(metadata)
        })
        .collect())
}

fn merge_queue_registry(static_queues: &[Value], runtime_queues: &[Value]) -> Vec<Value> {
    let mut by_id = std::collections::BTreeMap::<i64, Value>::new();
    for queue in static_queues.iter().chain(runtime_queues) {
        let Some(id) = int_field(queue, "id") else { continue; };
        let entry = by_id.entry(id).or_insert_with(|| serde_json::json!({}));
        if let (Some(target), Some(fields)) = (entry.as_object_mut(), queue.as_object()) {
            for (key, value) in fields {
                if !value.is_null() { target.insert(key.clone(), value.clone()); }
            }
        }
    }
    by_id.into_values().collect()
}

#[tauri::command]
pub async fn get_match_history_page(
    beg_index: usize,
    page_size: usize,
) -> Result<MatchHistoryPage, BridgeError> {
    let page_size = page_size.clamp(1, MATCH_HISTORY_MAX_PAGE_SIZE);
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let summoner: LcuSummoner =
        lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let end_index = beg_index.saturating_add(page_size).saturating_sub(1);
    let matches = fetch_match_summaries_range(
        &client,
        &connection,
        &summoner.puuid,
        beg_index,
        end_index,
        None,
    )
    .await?;
    let has_more = matches.len() == page_size;
    Ok(MatchHistoryPage {
        matches,
        beg_index,
        end_index,
        has_more,
    })
}

#[tauri::command]
pub async fn get_friend_match_history(
    puuid: String,
    beg_index: usize,
    page_size: usize,
    platform_id: Option<String>,
) -> Result<MatchHistoryPage, BridgeError> {
    if !valid_public_identifier(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid player identifier".to_owned(),
        ));
    }
    let page_size = page_size.clamp(1, MATCH_HISTORY_MAX_PAGE_SIZE);
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let end_index = beg_index.saturating_add(page_size).saturating_sub(1);
    // 前端可能传入展示用大区名（例如 `CN` 或本地化服务器名称）
    // 而非 SGP 平台 ID。此处先解析已知展示名称，对未知提示则直接忽略，
    // 以便本地 LCU / 当前大区回退逻辑仍可正常返回玩家战绩。
    // 若在此边界直接返回 `unsupported search region`，
    // 会导致即使英雄联盟客户端已连接，打野偏好浮窗
    // 也无法正常使用。
    let target_platform = platform_id
        .as_deref()
        .and_then(|value| resolve_search_platform(Some(value), &connection).ok());
    let current_platform = current_connection_platform(&connection);
    let platform = target_platform
        .as_deref()
        .filter(|value| Some(*value) != current_platform.as_deref());
    let matches =
        fetch_match_summaries_range(&client, &connection, &puuid, beg_index, end_index, platform)
            .await?;
    let has_more = matches.len() == page_size;
    Ok(MatchHistoryPage {
        matches,
        beg_index,
        end_index,
        has_more,
    })
}

#[tauri::command]
pub async fn get_current_game_snapshot(
    match_count: Option<usize>,
    _detail_count: Option<usize>,
) -> Result<CurrentGameSnapshot, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let match_count = match_count
        .unwrap_or(CURRENT_GAME_DEFAULT_MATCH_COUNT)
        .clamp(CURRENT_GAME_MIN_MATCH_COUNT, CURRENT_GAME_MAX_MATCH_COUNT);
    let mut snapshot = fetch_current_game_identity_snapshot(&client, &connection).await?;

    attach_current_game_stats(&client, &connection, &mut snapshot, match_count).await;
    Ok(snapshot)
}

#[tauri::command]
pub async fn get_current_game_identity_snapshot(include_sgp_roster: Option<bool>) -> Result<CurrentGameSnapshot, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let mut snapshot = fetch_current_game_identity_snapshot(&client, &connection).await?;
    if include_sgp_roster.unwrap_or(false) {
        ongoing_live_roster::supplement(&client, &connection, &mut snapshot).await;
    }
    Ok(snapshot)
}

#[tauri::command]
pub async fn get_current_game_player_summary(
    puuid: String,
    match_count: Option<usize>,
    detail_count: Option<usize>,
    platform_id: Option<String>,
    queue_tag: Option<String>,
    force_refresh: Option<bool>,
) -> Result<CurrentGamePlayerStats, BridgeError> {
    if !is_resolved_public_puuid(&puuid) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid current game player identifier".to_owned(),
        ));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let normalized_platform = platform_id
        .map(|value| normalize_supported_platform_id(&value))
        .transpose()?;
    let current_platform = current_connection_platform(&connection);
    // 目标大区与本机连接一致时传 None，保留 SGP 失败后的本机 LCU 兜底能力。
    let effective_platform = normalized_platform
        .as_deref()
        .filter(|value| Some(*value) != current_platform.as_deref());
    let match_count = match_count
        .unwrap_or(CURRENT_GAME_MIN_MATCH_COUNT)
        .clamp(CURRENT_GAME_MIN_MATCH_COUNT, CURRENT_GAME_MAX_MATCH_COUNT);
    let _detail_count = detail_count;
    let matches = fetch_matches_range_for_platform_with_tag(
        &client,
        &connection,
        &puuid,
        0,
        match_count.saturating_sub(1),
        effective_platform,
        Some(0),
        queue_tag.as_deref(),
        Some(force_refresh.unwrap_or(false)),
    )
    .await?;
    current_game_player_stats(&matches).ok_or_else(|| {
        BridgeError::LeagueClientRequest("current game player summary is empty".to_owned())
    })
}

#[tauri::command]
pub async fn get_current_game_player_summaries(
    players: Vec<PlayerSummaryRequest>,
    fast_match_count: Option<usize>,
    platform_id: Option<String>,
    queue_tag: Option<String>,
) -> Result<Vec<PlayerSummaryResult>, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let normalized_platform = platform_id
        .map(|value| normalize_supported_platform_id(&value))
        .transpose()?;
    let current_platform = current_connection_platform(&connection);
    let effective_platform = normalized_platform
        .filter(|value| Some(value.as_str()) != current_platform.as_deref());
    let match_count = fast_match_count
        .unwrap_or(CURRENT_GAME_MIN_MATCH_COUNT)
        .clamp(
            CURRENT_GAME_FAST_SUMMARY_MIN_MATCH_COUNT,
            CURRENT_GAME_MAX_MATCH_COUNT,
        );

    let results = stream::iter(players.into_iter().map(|request| {
        let client = client.clone();
        let connection = connection.clone();
        let effective_platform = effective_platform.clone();
        let queue_tag = queue_tag.clone();
        async move {
            let puuid = request.puuid;
            if !is_resolved_public_puuid(&puuid) {
                return PlayerSummaryResult {
                    puuid,
                    success: false,
                    summary: None,
                    error: Some("invalid current game player identifier".to_owned()),
                };
            }
            match fetch_matches_range_for_platform_with_tag(
                &client,
                &connection,
                &puuid,
                0,
                match_count.saturating_sub(1),
                effective_platform.as_deref(),
                Some(0),
                queue_tag.as_deref(),
                Some(false),
            )
            .await
            .map(|matches| current_game_player_stats(&matches))
            {
                Ok(Some(summary)) => PlayerSummaryResult {
                    puuid,
                    success: true,
                    summary: Some(summary),
                    error: None,
                },
                result => PlayerSummaryResult {
                    puuid,
                    success: false,
                    summary: None,
                    error: Some(if result.is_err() {
                        "current game player summary is unavailable".to_owned()
                    } else {
                        "current game player summary is empty".to_owned()
                    }),
                },
            }
        }
    }))
    .buffer_unordered(CURRENT_GAME_SUMMARY_CONCURRENCY)
    .collect::<Vec<_>>()
    .await;
    Ok(results)
}


fn game_from_sgp_summary(summary: &Value, game_id: &str) -> Option<Value> {
    let mut game = decode_sgp_json_payload(summary);
    if game.get("participants").and_then(Value::as_array).is_none() {
        if let Some(nested) = game.get("game").filter(|value| value.is_object()) {
            game = nested.clone();
        }
    }
    let participants = game.get("participants").and_then(Value::as_array)?.clone();
    if !is_match_summary_game(&game)
        || string_or_number_field(&game, "gameId").is_some_and(|id| id != game_id)
    {
        return None;
    }
    let object = game.as_object_mut()?;
    object.remove("frames");
    object.remove("timeline");
    object.remove("participantFrames");
    object
        .entry("gameId".to_owned())
        .or_insert_with(|| Value::String(game_id.to_owned()));

    if !object.contains_key("participantIdentities") {
        let identities = participants
            .iter()
            .filter_map(|participant| {
                let participant_id = participant.get("participantId")?.clone();
                let mut player = serde_json::Map::new();
                for key in [
                    "puuid",
                    "gameName",
                    "tagLine",
                    "summonerName",
                    "profileIconId",
                ] {
                    if let Some(value) = participant.get(key) {
                        player.insert(key.to_owned(), value.clone());
                    }
                }
                Some(serde_json::json!({
                    "participantId": participant_id,
                    "player": Value::Object(player),
                }))
            })
            .collect::<Vec<_>>();
        object.insert("participantIdentities".to_owned(), Value::Array(identities));
    }
    Some(Value::Object(object.clone()))
}

fn prefer_sgp_match_detail(expected_source: Option<&str>, platform_id: Option<&str>, local_platform: Option<&str>) -> bool {
    expected_source == Some("sgp")
        || matches!((platform_id, local_platform), (Some(target), Some(local)) if target != local)
}

#[tauri::command]
pub async fn get_match_detail(request: MatchDetailRequest) -> Result<MatchDetail, BridgeError> {
    // 兼容旧版命令：显式请求旧版完整结构的调用方
    // 将获得真实时间线帧数据，绝不返回伪造的空时间线。
    let core = get_match_core_detail(request.clone()).await?;
    let timeline = get_match_timeline(request).await?;
    Ok(MatchDetail {
        game_id: core.game_id,
        platform_id: core.platform_id,
        game_source: core.game_source,
        timeline_source: timeline.timeline_source,
        game: core.game,
        timeline: timeline.timeline,
    })
}

#[tauri::command]
pub async fn get_match_core_detail(
    request: MatchDetailRequest,
) -> Result<MatchCoreDetail, BridgeError> {
    let game_id = request.game_id;
    if game_id.is_empty() || !game_id.chars().all(|character| character.is_ascii_digit()) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid game identifier".to_owned(),
        ));
    }
    if let Some(source) = request.expected_source.as_deref() {
        if source != "sgp" && source != "lcu" {
            return Err(BridgeError::LeagueClientRequest(
                "invalid match detail source".to_owned(),
            ));
        }
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let local_platform = current_connection_platform(&connection);
    let platform_id = request
        .platform_id
        .as_deref()
        .map(normalize_supported_platform_id)
        .transpose()?
        .or_else(|| local_platform.clone());
    let prefer_sgp = prefer_sgp_match_detail(
        request.expected_source.as_deref(),
        platform_id.as_deref(),
        local_platform.as_deref(),
    );
    let game_path = format!("/lol-match-history/v1/games/{game_id}");
    // Akari 从 /SUMMARY 读取对局战斗字段，/DETAILS 包含时间线
    // 身份与帧数据，必须保持延迟到 get_match_timeline 时再拉取。
    let (game_result, sgp_detail_result) = tokio::join!(
        async {
            if prefer_sgp {
                Err(BridgeError::LeagueClientRequest("local match source skipped".to_owned()))
            } else {
                lcu_get::<Value>(&client, &connection, &game_path).await
            }
        },
        fetch_sgp_match_summary_for_platform(&client, &connection, &game_id, platform_id.as_deref()),
    );
    let sgp_game = sgp_detail_result.as_ref().ok()
        .and_then(|detail| game_from_sgp_summary(detail, &game_id));
    let cached_sgp_game = if sgp_game.is_none() {
        match platform_id.as_deref() {
            Some(platform) => cached_sgp_match_summary(platform, &game_id).await,
            None => None,
        }
        .and_then(|summary| game_from_sgp_summary(&summary, &game_id))
    } else {
        None
    };
    let (mut game, game_source) = if prefer_sgp {
        match sgp_game.or(cached_sgp_game) {
            Some(game) => (game, "sgp"),
            None => return Err(sgp_detail_result.err().unwrap_or_else(|| {
                BridgeError::LeagueClientRequest("target platform match detail is unavailable".to_owned())
            })),
        }
    } else {
        match game_result {
            Ok(game) => (game, "lcu"),
            Err(game_error) => match sgp_game.or(cached_sgp_game) {
                Some(game) => (game, "sgp"),
                None => return Err(game_error),
            },
        }
    };
    if let Some(game_version) = request.game_version.as_deref() {
        if let Some(object) = game.as_object_mut() {
            object
                .entry("gameVersion".to_owned())
                .or_insert_with(|| Value::String(game_version.to_owned()));
        }
    }
    if let Ok(sgp_detail) = &sgp_detail_result {
        apply_sgp_participant_fields_to_game(&mut game, sgp_detail);
    }
    normalize_game_perk_stats(&mut game);
    normalize_match_player_identities(&mut game, sgp_detail_result.as_ref().ok());
    Ok(MatchCoreDetail {
        game_id,
        platform_id,
        game_source,
        game,
    })
}

#[tauri::command]
pub async fn get_match_timeline(
    request: MatchDetailRequest,
) -> Result<MatchTimelineDetail, BridgeError> {
    let game_id = request.game_id;
    if game_id.is_empty() || !game_id.chars().all(|character| character.is_ascii_digit()) {
        return Err(BridgeError::LeagueClientRequest(
            "invalid game identifier".to_owned(),
        ));
    }
    if let Some(source) = request.expected_source.as_deref() {
        if source != "sgp" && source != "lcu" {
            return Err(BridgeError::LeagueClientRequest(
                "invalid match detail source".to_owned(),
            ));
        }
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let platform_id = request
        .platform_id
        .as_deref()
        .map(normalize_supported_platform_id)
        .transpose()?
        .or_else(|| current_connection_platform(&connection));
    let timeline =
        fetch_match_timeline(&client, &connection, &game_id, platform_id.as_deref()).await?;
    Ok(MatchTimelineDetail {
        game_id,
        timeline_source: timeline.0,
        timeline: timeline.1,
    })
}

async fn fetch_match_timeline(
    client: &Client,
    connection: &LcuConnection,
    game_id: &str,
    platform_id: Option<&str>,
) -> Result<(&'static str, Value), BridgeError> {
    fetch_timeline_with_fallback(
        game_id,
        fetch_sgp_timeline_for_platform(client, connection, game_id, platform_id),
        || async {
            let path = format!("/lol-match-history/v1/game-timelines/{game_id}");
            let timeline = lcu_get::<Value>(client, connection, &path).await?;
            if timeline.get("frames").and_then(Value::as_array).is_none() {
                return Err(BridgeError::LeagueClientRequest("LCU response did not include timeline frames".to_owned()));
            }
            Ok(timeline)
        },
    ).await
}

include!("timeline_loading.rs");

#[tauri::command]
pub async fn get_friend_rankings() -> Result<FriendRankings, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let summoner: LcuSummoner =
        lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let current_name = if summoner.game_name.is_empty() {
        summoner.display_name.clone()
    } else {
        summoner.game_name.clone()
    };
    let mut profiles = fetch_friend_profiles(&client, &connection)
        .await
        .unwrap_or_default();
    profiles.retain(|profile| profile.id != summoner.puuid);
    profiles.push(FriendProfile {
        id: summoner.puuid,
        game_name: current_name,
        tag_line: summoner.tag_line,
        profile_icon_id: summoner.profile_icon_id.map(i64::from),
        availability: "online".to_owned(),
        game_status: "当前账号".to_owned(),
        is_current_user: true,
    });

    let platform_id = current_connection_platform(&connection);
    let region_name = platform_id
        .as_deref()
        .map(platform_display_name)
        .or_else(|| connection.region.clone());
    let mut entries: Vec<FriendRankingEntry> = stream::iter(profiles.into_iter().map(|profile| {
        let client = client.clone();
        let connection = connection.clone();
        let platform_id = platform_id.clone();
        let region_name = region_name.clone();
        async move {
            let ranked = fetch_ranked(&client, &connection, &profile.id)
                .await
                .unwrap_or_default()
                .into_iter()
                .map(FriendRankedEntry::from)
                .collect();
            FriendRankingEntry {
                summoner_level: None,
                id: profile.id,
                game_name: profile.game_name,
                tag_line: profile.tag_line,
                profile_icon_id: profile.profile_icon_id,
                region: region_name,
                platform_id,
                availability: profile.availability,
                game_status: profile.game_status,
                is_current_user: profile.is_current_user,
                privacy: CareerPrivacy::Unknown,
                privacy_source: None,
                ranked,
                ranked_status: None,
                match_history_available: None,
                assets: None,
                champion_mastery: None,
                hero_ranking_candidates: None,
                hero_ranking: None,
            }
        }
    }))
    .buffer_unordered(8)
    .collect()
    .await;
    mark_systemic_missing_losses(&mut entries);

    Ok(FriendRankings {
        entries,
        updated_at: now_iso8601(),
    })
}
