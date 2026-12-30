#[tauri::command]
pub async fn collect_current_account() -> Result<CollectedAccount, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;

    let summoner: LcuSummoner =
        lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let ranked = fetch_ranked(&client, &connection, &summoner.puuid).await?;

    let game_name = if summoner.game_name.is_empty() {
        summoner.display_name
    } else {
        summoner.game_name
    };
    let region = connection.region.clone().unwrap_or_else(|| "CN".to_owned());
    let sgp_server_id = connection
        .rso_platform_id
        .clone()
        .or_else(|| connection.region.clone());
    Ok(CollectedAccount {
        account: CollectedIdentity {
            puuid: summoner.puuid,
            region,
            sgp_server_id,
            game_name,
            tag_line: summoner.tag_line,
            profile_icon_id: summoner.profile_icon_id,
            summoner_level: summoner.summoner_level,
        },
        ranked,
        collected_at: now_iso8601(),
        source: "league-client",
        collector_version: env!("CARGO_PKG_VERSION"),
    })
}

#[tauri::command]
pub async fn get_league_snapshot() -> Result<LeagueSnapshot, BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let summoner: LcuSummoner =
        lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner").await?;
    let ranked = fetch_ranked(&client, &connection, &summoner.puuid).await?;
    let matches = fetch_recent_matches(&client, &connection, &summoner.puuid)
        .await
        .unwrap_or_default();
    let friends = fetch_friends(&client, &connection)
        .await
        .unwrap_or_default();
    let static_data = static_game_data(&client, &connection, None).await;
    let champions = static_data.champions.clone();
    let items = static_data.items.clone();
    let perks = static_data.perks.clone();
    let spells = static_data.spells.clone();
    let augments = static_data.augments.clone();
    let assets = fetch_account_assets(
        &client,
        &connection,
        summoner.summoner_id,
        &summoner.puuid,
        true,
    )
    .await;
    let champion_mastery = fetch_champion_mastery_summary(&client, &connection, &summoner.puuid, 8)
        .await
        .ok()
        .and_then(ChampionMasterySummary::into_option);
    let phase = fetch_gameflow_phase(&client, &connection)
        .await
        .unwrap_or_else(|_| "ready".to_owned());
    let game_name = if summoner.game_name.is_empty() {
        summoner.display_name
    } else {
        summoner.game_name
    };
    let region = connection.region.clone().unwrap_or_else(|| "CN".to_owned());
    let sgp_server_id = connection
        .rso_platform_id
        .clone()
        .or_else(|| connection.region.clone());

    Ok(LeagueSnapshot {
        phase: normalize_phase(&phase),
        account: CollectedIdentity {
            puuid: summoner.puuid,
            region,
            sgp_server_id,
            game_name,
            tag_line: summoner.tag_line,
            profile_icon_id: summoner.profile_icon_id,
            summoner_level: summoner.summoner_level,
        },
        ranked,
        matches,
        friends,
        champions,
        items,
        perks,
        spells,
        augments,
        assets,
        champion_mastery,
        collected_at: now_iso8601(),
    })
}

async fn fetch_account_assets(
    client: &Client,
    connection: &LcuConnection,
    summoner_id: Option<i64>,
    puuid: &str,
    allow_current_account_fallbacks: bool,
) -> AccountAssets {
    let champion_inventory = match summoner_id {
        Some(summoner_id) => {
            let path = format!("/lol-champions/v1/inventories/{summoner_id}/champions");
            lcu_get::<Vec<Value>>(client, connection, &path).await.ok()
        }
        None => None,
    };
    let champions = if let Some(entries) = champion_inventory.as_ref() {
        Some(count_owned_or_all(entries))
    } else if allow_current_account_fallbacks {
        lcu_get::<Vec<Value>>(
            client,
            connection,
            "/lol-champions/v1/owned-champions-minimal",
        )
        .await
        .ok()
        .map(|entries| count_owned_or_all(&entries))
    } else {
        None
    };
    let skin_inventory_total = match summoner_id {
        Some(summoner_id) => {
            let path = format!("/lol-champions/v1/inventories/{summoner_id}/skins-minimal");
            lcu_get::<Value>(client, connection, &path)
                .await
                .ok()
                .as_ref()
                .and_then(count_inventory_entries)
        }
        None => None,
    };
    let skin_inventory =
        skin_inventory_total.and_then(|total| premium_skin_count(total, champions));
    let skins = champion_inventory.as_ref().map(|entries| {
        entries
            .iter()
            .filter_map(|champion| champion.get("skins").and_then(Value::as_array))
            .flatten()
            .filter(|skin| available_skin_entry(skin) && !is_base_skin(skin))
            .count()
    });
    let chromas = champion_inventory.as_ref().map(|entries| {
        entries
            .iter()
            .filter_map(|champion| champion.get("skins").and_then(Value::as_array))
            .flatten()
            .filter_map(|skin| skin.get("chromas").and_then(Value::as_array))
            .flatten()
            .filter(|chroma| owned_inventory_entry(chroma) && !is_base_skin(chroma))
            .filter_map(inventory_entry_id)
            .collect::<HashSet<_>>()
            .len()
    });
    let player_inventory_path = format!("/lol-inventory/v1/players/{puuid}/inventory");
    let player_inventory = lcu_get::<Value>(client, connection, &player_inventory_path)
        .await
        .ok();
    AccountAssets {
        champions,
        skins: skins.or(skin_inventory).or(player_inventory
            .as_ref()
            .and_then(|value| count_inventory_type(value, &["CHAMPION_SKIN", "SKIN"]))),
        chromas: current_account_inventory_count(
            client,
            connection,
            &["CHAMPION_CHROMA", "CHROMA"],
            allow_current_account_fallbacks,
        )
        .await
        .or(chromas)
        .or(player_inventory
            .as_ref()
            .and_then(|value| count_inventory_type(value, &["CHAMPION_CHROMA", "CHROMA"]))
            .filter(|count| *count > 0)),
        ward_skins: player_inventory
            .as_ref()
            .and_then(|value| count_inventory_type(value, &["WARD_SKIN", "WARD"]))
            .or(current_account_inventory_count(
                client,
                connection,
                &["WARD_SKIN", "WARD"],
                allow_current_account_fallbacks,
            )
            .await)
            .or(fetch_collection_count(
                client,
                connection,
                summoner_id,
                "ward-skins",
                allow_current_account_fallbacks,
            )
            .await),
        profile_icons: current_account_inventory_total_count(
            client,
            connection,
            &["SUMMONER_ICON", "PROFILE_ICON"],
            allow_current_account_fallbacks,
        )
        .await
        .or(player_inventory
            .as_ref()
            .and_then(|value| count_inventory_type(value, &["SUMMONER_ICON", "PROFILE_ICON"])))
        .or(current_account_direct_collection_total_count(
            client,
            connection,
            "/lol-summoner/v2/summoner-icons",
            allow_current_account_fallbacks,
        )
        .await)
        .or(current_account_direct_collection_count(
            client,
            connection,
            "/lol-summoner/v2/summoner-icons",
            allow_current_account_fallbacks,
        )
        .await)
        .or(fetch_collection_count(
            client,
            connection,
            summoner_id,
            "summoner-icons",
            allow_current_account_fallbacks,
        )
        .await),
        emotes: current_account_direct_collection_total_count(
            client,
            connection,
            "/lol-inventory/v1/inventory/emotes",
            allow_current_account_fallbacks,
        )
        .await
        .or(player_inventory
            .as_ref()
            .and_then(|value| count_inventory_type(value, &["EMOTE"])))
        .or(current_account_direct_collection_count(
            client,
            connection,
            "/lol-inventory/v1/inventory/emotes",
            allow_current_account_fallbacks,
        )
        .await)
        .or(fetch_collection_count(
            client,
            connection,
            summoner_id,
            "emotes",
            allow_current_account_fallbacks,
        )
        .await)
        .or(current_account_inventory_count(
            client,
            connection,
            &["EMOTE"],
            allow_current_account_fallbacks,
        )
        .await),
    }
}

async fn fetch_champion_mastery_summary(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    count: usize,
) -> Result<ChampionMasterySummary, BridgeError> {
    let count = count.clamp(1, 20);
    let top_path = format!("/lol-champion-mastery/v1/{puuid}/champion-mastery/top?count={count}");
    if let Ok(response) = lcu_post_json::<LcuChampionMasteryTopResponse>(
        client,
        connection,
        &top_path,
        &serde_json::json!({ "skipCache": true }),
    )
    .await
    {
        let top_champions = normalize_mastery_entries(response.masteries, count);
        if response.score.is_some() || !top_champions.is_empty() {
            return Ok(ChampionMasterySummary {
                score: response.score,
                top_champions,
            });
        }
    }

    let full_path = format!("/lol-champion-mastery/v1/{puuid}/champion-mastery");
    let entries = lcu_get::<Vec<ChampionMasteryEntry>>(client, connection, &full_path).await?;
    let score = entries
        .iter()
        .map(|entry| entry.champion_points.max(0))
        .sum::<i64>();
    Ok(ChampionMasterySummary {
        score: (score > 0).then_some(score),
        top_champions: normalize_mastery_entries(entries, count),
    })
}

fn normalize_mastery_entries(
    entries: Vec<ChampionMasteryEntry>,
    count: usize,
) -> Vec<ChampionMasteryEntry> {
    let mut entries = normalize_mastery_entries_all(entries);
    entries.truncate(count);
    entries
}

fn normalize_mastery_entries_all(entries: Vec<ChampionMasteryEntry>) -> Vec<ChampionMasteryEntry> {
    let mut entries = entries
        .into_iter()
        .filter(|entry| entry.champion_id > 0 && entry.champion_points > 0)
        .collect::<Vec<_>>();
    entries.sort_by(|left, right| {
        right
            .champion_points
            .cmp(&left.champion_points)
            .then_with(|| right.champion_level.cmp(&left.champion_level))
            .then_with(|| left.champion_id.cmp(&right.champion_id))
    });
    entries
}

async fn current_account_direct_collection_total_count(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
    allow_current_account_fallbacks: bool,
) -> Option<usize> {
    if !allow_current_account_fallbacks {
        return None;
    }
    fetch_direct_collection_total_count(client, connection, path).await
}

async fn current_account_direct_collection_count(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
    allow_current_account_fallbacks: bool,
) -> Option<usize> {
    if !allow_current_account_fallbacks {
        return None;
    }
    fetch_direct_collection_count(client, connection, path).await
}

async fn current_account_inventory_count(
    client: &Client,
    connection: &LcuConnection,
    candidates: &[&str],
    allow_current_account_fallbacks: bool,
) -> Option<usize> {
    if !allow_current_account_fallbacks {
        return None;
    }
    fetch_inventory_count(client, connection, candidates)
        .await
        .filter(|count| *count > 0)
}

async fn current_account_inventory_total_count(
    client: &Client,
    connection: &LcuConnection,
    candidates: &[&str],
    allow_current_account_fallbacks: bool,
) -> Option<usize> {
    if !allow_current_account_fallbacks {
        return None;
    }
    fetch_inventory_total_count(client, connection, candidates)
        .await
        .filter(|count| *count > 0)
}

async fn fetch_direct_collection_total_count(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
) -> Option<usize> {
    lcu_get::<Value>(client, connection, path)
        .await
        .ok()
        .as_ref()
        .and_then(count_all_inventory_entries)
}

async fn fetch_direct_collection_count(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
) -> Option<usize> {
    lcu_get::<Value>(client, connection, path)
        .await
        .ok()
        .as_ref()
        .and_then(count_inventory_entries)
}

async fn fetch_collection_count(
    client: &Client,
    connection: &LcuConnection,
    summoner_id: Option<i64>,
    collection: &str,
    allow_current_account_fallbacks: bool,
) -> Option<usize> {
    let mut paths = Vec::new();
    if let Some(summoner_id) = summoner_id {
        paths.push(format!(
            "/lol-collections/v1/inventories/{summoner_id}/{collection}"
        ));
    }
    if allow_current_account_fallbacks {
        paths.push(format!("/lol-collections/v1/inventories/{collection}"));
    }
    for path in paths {
        if let Ok(value) = lcu_get::<Value>(client, connection, &path).await {
            if let Some(count) = count_inventory_entries(&value) {
                return Some(count);
            }
        }
    }
    None
}

fn owned_inventory_entry(value: &Value) -> bool {
    value
        .get("ownership")
        .and_then(|ownership| ownership.get("owned"))
        .and_then(Value::as_bool)
        .or_else(|| value.get("owned").and_then(Value::as_bool))
        .unwrap_or(false)
}

fn inventory_entry_id(value: &Value) -> Option<String> {
    ["id", "itemId", "inventoryId", "contentId"]
        .into_iter()
        .find_map(|field| {
            let entry = value.get(field)?;
            entry
                .as_str()
                .map(ToOwned::to_owned)
                .or_else(|| entry.as_i64().map(|id| id.to_string()))
        })
}

fn available_skin_entry(value: &Value) -> bool {
    if owned_inventory_entry(value) {
        return true;
    }
    let Some(ownership) = value.get("ownership") else {
        return false;
    };
    ownership
        .get("loyaltyReward")
        .and_then(Value::as_bool)
        .unwrap_or(false)
        || ownership
            .get("freeToPlayReward")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        || ownership
            .get("rental")
            .and_then(|rental| rental.get("rented"))
            .and_then(Value::as_bool)
            .unwrap_or(false)
}

fn premium_skin_count(total_skins: usize, owned_champions: Option<usize>) -> Option<usize> {
    total_skins.checked_sub(owned_champions?)
}

fn is_base_skin(value: &Value) -> bool {
    for field in ["isBase", "isBaseSkin", "isDefault", "isDefaultSkin"] {
        if let Some(is_base) = value.get(field).and_then(Value::as_bool) {
            return is_base;
        }
    }
    value
        .get("id")
        .and_then(Value::as_i64)
        .is_some_and(|id| id % 1000 == 0)
}

async fn fetch_inventory_count(
    client: &Client,
    connection: &LcuConnection,
    candidates: &[&str],
) -> Option<usize> {
    for candidate in candidates {
        for path in [
            format!("/lol-inventory/v1/inventory?inventoryTypes={candidate}"),
            format!("/lol-inventory/v1/inventory/{candidate}"),
            format!("/lol-inventory/v2/inventory/{candidate}"),
        ] {
            if let Ok(value) = lcu_get::<Value>(client, connection, &path).await {
                if let Some(count) = count_inventory_type(&value, &[*candidate])
                    .or_else(|| count_inventory_entries(&value))
                {
                    if count > 0 {
                        return Some(count);
                    }
                }
            }
        }
    }

    let inventory = lcu_get::<Value>(client, connection, "/lol-inventory/v1/inventory")
        .await
        .ok()?;
    count_inventory_type(&inventory, candidates)
}

async fn fetch_inventory_total_count(
    client: &Client,
    connection: &LcuConnection,
    candidates: &[&str],
) -> Option<usize> {
    for candidate in candidates {
        for path in [
            format!("/lol-inventory/v1/inventory?inventoryTypes={candidate}"),
            format!("/lol-inventory/v1/inventory/{candidate}"),
            format!("/lol-inventory/v2/inventory/{candidate}"),
        ] {
            if let Ok(value) = lcu_get::<Value>(client, connection, &path).await {
                if let Some(count) = count_all_inventory_entries(&value) {
                    if count > 0 {
                        return Some(count);
                    }
                }
            }
        }
    }
    None
}

fn count_all_inventory_entries(value: &Value) -> Option<usize> {
    value
        .as_array()
        .map(|entries| entries.len())
        .or_else(|| {
            value
                .get("items")
                .and_then(Value::as_array)
                .map(|entries| entries.len())
        })
        .or_else(|| {
            value
                .get("inventory")
                .and_then(Value::as_array)
                .map(|entries| entries.len())
        })
        .or_else(|| {
            let object = value.as_object()?;
            object
                .values()
                .find_map(|entry| entry.as_array().map(|entries| entries.len()))
                .or_else(|| (!object.is_empty()).then_some(object.len()))
        })
}

fn count_inventory_entries(value: &Value) -> Option<usize> {
    value
        .as_array()
        .map(|entries| count_owned_or_all(entries))
        .or_else(|| {
            value
                .get("items")
                .and_then(Value::as_array)
                .map(|entries| count_owned_or_all(entries))
        })
        .or_else(|| {
            value
                .get("inventory")
                .and_then(Value::as_array)
                .map(|entries| count_owned_or_all(entries))
        })
        .or_else(|| {
            ["count", "owned", "total"]
                .into_iter()
                .find_map(|field| value.get(field)?.as_u64().map(|count| count as usize))
        })
        .or_else(|| {
            let object = value.as_object()?;
            object
                .values()
                .find_map(|entry| entry.as_array().map(|entries| count_owned_or_all(entries)))
                .or_else(|| {
                    (!object.is_empty()
                        && object
                            .values()
                            .all(|entry| entry.is_object() || entry.is_null()))
                    .then_some(object.len())
                })
                .or_else(|| {
                    let values = object.values().collect::<Vec<_>>();
                    (!values.is_empty()
                        && values
                            .iter()
                            .all(|entry| entry.is_boolean() || entry.is_number()))
                    .then(|| {
                        values
                            .into_iter()
                            .filter(|entry| {
                                entry.as_bool().unwrap_or(false)
                                    || entry.as_u64().is_some_and(|count| count > 0)
                            })
                            .count()
                    })
                })
        })
}

fn count_owned_or_all(entries: &[Value]) -> usize {
    let has_ownership = entries.iter().any(|entry| {
        entry.get("owned").and_then(Value::as_bool).is_some()
            || entry
                .get("ownership")
                .and_then(|ownership| ownership.get("owned"))
                .and_then(Value::as_bool)
                .is_some()
    });
    if has_ownership {
        entries
            .iter()
            .filter(|entry| owned_inventory_entry(entry))
            .count()
    } else {
        entries.len()
    }
}

fn count_inventory_type(value: &Value, candidates: &[&str]) -> Option<usize> {
    if let Some(object) = value.as_object() {
        for (key, entry) in object {
            let normalized_key = key.to_ascii_uppercase();
            if candidates
                .iter()
                .any(|candidate| normalized_key.contains(candidate))
            {
                if let Some(count) = count_inventory_entries(entry) {
                    return Some(count);
                }
            }
        }
        for wrapper in ["items", "inventory", "data"] {
            if let Some(entry) = object.get(wrapper) {
                if let Some(count) = count_inventory_type(entry, candidates) {
                    return Some(count);
                }
            }
        }
    }
    let entries = value
        .as_array()
        .or_else(|| value.get("items").and_then(Value::as_array))
        .or_else(|| value.get("inventory").and_then(Value::as_array))?;
    let has_inventory_type = entries.iter().any(|entry| {
        ["inventoryType", "type", "itemType"]
            .into_iter()
            .any(|field| string_field(entry, field).is_some())
    });
    if !has_inventory_type {
        return None;
    }
    let matching = entries
        .iter()
        .filter(|entry| {
            ["inventoryType", "type", "itemType"]
                .into_iter()
                .filter_map(|field| string_field(entry, field))
                .any(|kind| {
                    let normalized = kind.to_ascii_uppercase();
                    candidates
                        .iter()
                        .any(|candidate| normalized.contains(candidate))
                })
        })
        .collect::<Vec<_>>();
    let has_ownership = matching.iter().any(|entry| {
        entry.get("owned").and_then(Value::as_bool).is_some()
            || entry
                .get("ownership")
                .and_then(|ownership| ownership.get("owned"))
                .and_then(Value::as_bool)
                .is_some()
    });
    Some(if has_ownership {
        matching
            .into_iter()
            .filter(|entry| owned_inventory_entry(entry))
            .count()
    } else {
        matching.len()
    })
}
