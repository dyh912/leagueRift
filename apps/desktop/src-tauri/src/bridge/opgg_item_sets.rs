#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyOpggItemSetRequest {
    pub champion_id: i64,
    pub mode: String,
    pub champion_name: String,
    pub blocks: Vec<OpggItemSetBlock>,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggItemSetBlock {
    pub r#type: String,
    pub item_ids: Vec<i64>,
}

static OPGG_ITEM_SET_WRITE_LOCK: OnceLock<tokio::sync::Mutex<()>> = OnceLock::new();

fn opgg_item_set_uid(request: &ApplyOpggItemSetRequest) -> String {
    format!("leaguerift-opgg-{}-{}", request.champion_id, request.mode)
}

fn opgg_mode_map(mode: &str) -> Option<i64> {
    match mode {
        "ranked" | "urf" => Some(11),
        "aram" => Some(12),
        "arena" => Some(30),
        "nexus_blitz" => Some(21),
        _ => None,
    }
}

fn build_opgg_item_set(
    request: &ApplyOpggItemSetRequest,
    items: &[Value],
) -> Result<Value, String> {
    let map = opgg_mode_map(&request.mode).ok_or_else(|| "该模式没有 OP.GG 推荐装备".to_owned())?;
    if request.champion_id <= 0 || request.champion_name.trim().is_empty() {
        return Err("英雄数据不完整".to_owned());
    }
    let allowed = items
        .iter()
        .filter(|item| {
            item.get("inStore").and_then(Value::as_bool) != Some(false)
                && item
                    .get("name")
                    .and_then(Value::as_str)
                    .is_some_and(|name| !name.trim().is_empty())
                && item
                    .get("maps")
                    .and_then(Value::as_array)
                    .is_none_or(|maps| maps.iter().any(|id| id.as_i64() == Some(map)))
        })
        .filter_map(|item| item.get("id").and_then(Value::as_i64))
        .filter(|id| *id > 0)
        .collect::<HashSet<_>>();
    let mut blocks = Vec::new();
    for (kind, title) in [
        ("starter", "起始装备"),
        ("boots", "鞋子"),
        ("core", "核心装备"),
        ("situational", "可选装备"),
    ] {
        let mut seen = HashSet::new();
        let ids = request
            .blocks
            .iter()
            .filter(|block| block.r#type == kind)
            .flat_map(|block| &block.item_ids)
            .filter(|id| **id > 0 && allowed.contains(id) && seen.insert(**id))
            .map(|id| serde_json::json!({ "id": id.to_string(), "count": 1 }))
            .collect::<Vec<_>>();
        if !ids.is_empty() {
            blocks.push(serde_json::json!({"type": title, "items": ids}));
        }
    }
    if request.blocks.iter().any(|block| {
        !matches!(
            block.r#type.as_str(),
            "starter" | "boots" | "core" | "situational"
        )
    }) {
        return Err("装备 Block 类型不支持".to_owned());
    }
    if blocks.is_empty() {
        return Err("当前版本 GameData 中没有有效推荐装备".to_owned());
    }
    Ok(serde_json::json!({
        "uid": opgg_item_set_uid(request), "title": format!("[LeagueRift · OP.GG] {}", request.champion_name.trim()),
        "associatedChampions": [request.champion_id], "associatedMaps": [map],
        "map": "any", "mode": "any", "type": "custom", "sortrank": 0, "startedFrom": "blank", "blocks": blocks,
    }))
}

fn replace_opgg_item_set(collection: &Value, item_set: &Value) -> Result<Value, String> {
    let existing = collection
        .get("itemSets")
        .and_then(Value::as_array)
        .ok_or_else(|| "客户端 Item Set 集合格式改变，未写入".to_owned())?;
    let uid = item_set
        .get("uid")
        .and_then(Value::as_str)
        .ok_or_else(|| "Item Set UID 缺失".to_owned())?;
    let mut updated = collection.clone();
    let sets = existing
        .iter()
        .filter(|set| set.get("uid").and_then(Value::as_str) != Some(uid))
        .cloned()
        .chain(std::iter::once(item_set.clone()))
        .collect::<Vec<_>>();
    if existing.iter().any(|set| {
        set.get("uid").and_then(Value::as_str) == Some(uid)
            && !set
                .get("title")
                .and_then(Value::as_str)
                .is_some_and(|title| title.starts_with("[LeagueRift · OP.GG] "))
    }) {
        return Err("Item Set UID 与用户方案冲突，未修改".to_owned());
    }
    updated["itemSets"] = Value::Array(sets);
    Ok(updated)
}

fn discover_opgg_item_set_path(swagger: &Value, summoner_id: i64) -> Result<String, String> {
    let paths = swagger
        .get("paths")
        .and_then(Value::as_object)
        .ok_or_else(|| "客户端未暴露 Item Set API schema".to_owned())?;
    let (path, _) = paths
        .iter()
        .find(|(path, methods)| {
            path.starts_with("/lol-item-sets/")
                && path.ends_with("/sets")
                && path.contains("{summonerId}")
                && methods.get("get").is_some()
                && methods.get("put").is_some()
        })
        .ok_or_else(|| "当前客户端未暴露可读写的 Item Set API，未写入".to_owned())?;
    Ok(path.replace("{summonerId}", &summoner_id.to_string()))
}

fn opgg_selected_champion(session: &Value) -> Option<i64> {
    let cell = session.get("localPlayerCellId")?.as_i64()?;
    let player = session
        .get("myTeam")?
        .as_array()?
        .iter()
        .find(|player| player.get("cellId").and_then(Value::as_i64) == Some(cell))?;
    ["championId", "selectedChampionId", "championPickIntent"]
        .into_iter()
        .find_map(|key| player.get(key).and_then(Value::as_i64).filter(|id| *id > 0))
}

async fn ensure_opgg_selected_champion(
    client: &Client,
    connection: &LcuConnection,
    champion_id: i64,
) -> Result<(), BridgeError> {
    ensure_champ_select_phase(client, connection).await?;
    let session = tournament_lcu_get(client, connection, "/lol-champ-select/v1/session").await?;
    if opgg_selected_champion(&session) != Some(champion_id) {
        return Err(BridgeError::LeagueClientRequest(
            "当前英雄已改变，未应用过期推荐".to_owned(),
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn apply_opgg_item_set(request: ApplyOpggItemSetRequest) -> Result<(), BridgeError> {
    let _guard = OPGG_ITEM_SET_WRITE_LOCK
        .get_or_init(|| tokio::sync::Mutex::new(()))
        .lock()
        .await;
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    ensure_opgg_selected_champion(&client, &connection, request.champion_id).await?;
    let gameflow = tournament_lcu_get(&client, &connection, "/lol-gameflow/v1/session").await?;
    let mode = gameflow
        .pointer("/gameData/queue/gameMode")
        .and_then(Value::as_str);
    let expected = match mode {
        Some("CLASSIC") => "ranked",
        Some("ARAM") => "aram",
        Some("CHERRY") => "arena",
        Some("URF" | "ARURF") => "urf",
        Some("NEXUSBLITZ") => "nexus_blitz",
        _ => "unknown",
    };
    if expected != request.mode {
        return Err(BridgeError::LeagueClientRequest(
            "当前模式已改变或未知，未导入过期装备方案".into(),
        ));
    }
    // 从当前运行中的客户端探测接口端点，绝不预先假设写入接口。
    let swagger = match tournament_lcu_get(&client, &connection, "/swagger/v3/openapi.json").await {
        Ok(value) => value,
        Err(_) => tournament_lcu_get(&client, &connection, "/swagger/v2/swagger.json").await?,
    };
    let summoner =
        tournament_lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let summoner_id = summoner
        .get("summonerId")
        .and_then(Value::as_i64)
        .filter(|id| *id > 0)
        .ok_or_else(|| BridgeError::LeagueClientRequest("当前召唤师 ID 不可用".into()))?;
    let path = discover_opgg_item_set_path(&swagger, summoner_id)
        .map_err(BridgeError::LeagueClientRequest)?;
    let registry = get_game_data_registry().await?;
    if registry.version.is_none() {
        return Err(BridgeError::LeagueClientRequest(
            "当前版本 GameData 未就绪，未导入装备".into(),
        ));
    }
    let item_set =
        build_opgg_item_set(&request, &registry.items).map_err(BridgeError::LeagueClientRequest)?;
    let original = tournament_lcu_get(&client, &connection, &path).await?;
    let replacement =
        replace_opgg_item_set(&original, &item_set).map_err(BridgeError::LeagueClientRequest)?;
    ensure_opgg_selected_champion(&client, &connection, request.champion_id).await?;
    // 替换装备方案集合前先检测是否存在外部修改。
    let latest = tournament_lcu_get(&client, &connection, &path).await?;
    if latest != original {
        return Err(BridgeError::LeagueClientRequest(
            "客户端装备方案刚被修改，请重试".into(),
        ));
    }
    opgg_lcu_put(&client, &connection, &path, &replacement).await?;
    let observed = tournament_lcu_get(&client, &connection, &path).await?;
    let uid = opgg_item_set_uid(&request);
    let sets = observed
        .get("itemSets")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            BridgeError::LeagueClientRequest("Item Set 写后读取格式改变，导入未确认".into())
        })?;
    let own = sets
        .iter()
        .filter(|set| set.get("uid").and_then(Value::as_str) == Some(&uid))
        .collect::<Vec<_>>();
    if own.len() != 1
        || ["blocks", "associatedChampions", "associatedMaps", "title"]
            .iter()
            .any(|key| own[0].get(*key) != item_set.get(*key))
    {
        return Err(BridgeError::LeagueClientRequest(
            "客户端未保存推荐装备方案，导入未确认".into(),
        ));
    }
    let preserved = original["itemSets"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|set| set.get("uid").and_then(Value::as_str) != Some(&uid));
    if preserved.clone().any(|set| !sets.contains(set)) {
        return Err(BridgeError::LeagueClientRequest(
            "客户端装备方案写后校验失败，用户方案存在差异".into(),
        ));
    }
    Ok(())
}
