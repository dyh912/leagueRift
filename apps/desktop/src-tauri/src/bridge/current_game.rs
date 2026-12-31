#[derive(Clone)]
struct CachedIdentityContext {
    connection_identity: String,
    cached_at: Instant,
    summoner: LcuSummoner,
    friends: Vec<FriendProfile>,
}

static IDENTITY_CONTEXT_CACHE: OnceLock<tokio::sync::Mutex<Option<CachedIdentityContext>>> = OnceLock::new();

fn identity_context_cache() -> &'static tokio::sync::Mutex<Option<CachedIdentityContext>> {
    IDENTITY_CONTEXT_CACHE.get_or_init(|| tokio::sync::Mutex::new(None))
}

async fn load_identity_context(
    client: &Client,
    connection: &LcuConnection,
) -> Result<(LcuSummoner, Vec<FriendProfile>), BridgeError> {
    let mut cache = identity_context_cache().lock().await;
    let identity = connection_identity(connection);
    if let Some(cached) = cache.as_ref().filter(|cached| {
        cached.cached_at.elapsed() < Duration::from_secs(30)
            && cached.connection_identity == identity
    }) {
        return Ok((cached.summoner.clone(), cached.friends.clone()));
    }
    let (summoner, friends) = tokio::join!(
        lcu_get::<LcuSummoner>(client, connection, "/lol-summoner/v1/current-summoner"),
        fetch_friend_profiles(client, connection),
    );
    let context = CachedIdentityContext {
        connection_identity: identity,
        cached_at: Instant::now(),
        summoner: summoner?,
        friends: friends.unwrap_or_default(),
    };
    let result = (context.summoner.clone(), context.friends.clone());
    *cache = Some(context);
    Ok(result)
}

fn empty_current_game_snapshot(phase: &'static str, local_puuid: &str) -> CurrentGameSnapshot {
    CurrentGameSnapshot {
        phase,
        game_id: None,
        queue_id: None,
        queue_name: None,
        map_id: None,
        map_name: None,
        game_mode: None,
        region: None,
        platform_id: None,
        local_puuid: local_puuid.to_owned(),
        teams: Vec::new(),
        premade_groups: Vec::new(),
        collected_at: Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true),
    }
}

fn current_game_base_from_session(
    phase: &'static str,
    local_puuid: &str,
    session: Option<&Value>,
) -> CurrentGameSnapshot {
    let game_data = session.and_then(|value| value.get("gameData"));
    let queue = game_data.and_then(|value| value.get("queue"));
    let map = session
        .and_then(|value| value.get("map"))
        .or_else(|| game_data.and_then(|value| value.get("map")));
    CurrentGameSnapshot {
        phase,
        game_id: game_data
            .and_then(|value| string_or_number_field(value, "gameId"))
            .or_else(|| session.and_then(|value| string_or_number_field(value, "gameId"))),
        queue_id: queue
            .and_then(|value| int_field(value, "id"))
            .or_else(|| game_data.and_then(|value| int_field(value, "queueId")))
            .or_else(|| game_data.and_then(|value| int_field(value, "gameQueueConfigId"))),
        queue_name: queue
            .and_then(|value| string_field(value, "name"))
            .or_else(|| queue.and_then(|value| string_field(value, "description"))),
        map_id: map
            .and_then(|value| int_field(value, "id"))
            .or_else(|| game_data.and_then(|value| int_field(value, "mapId"))),
        map_name: map
            .and_then(|value| string_field(value, "name"))
            .or_else(|| map.and_then(|value| string_field(value, "mapStringId"))),
        game_mode: queue
            .and_then(|value| string_field(value, "gameMode"))
            .or_else(|| session.and_then(|value| string_field(value, "gameMode")))
            .or_else(|| game_data.and_then(|value| string_field(value, "gameMode"))),
        region: None,
        platform_id: None,
        local_puuid: local_puuid.to_owned(),
        teams: Vec::new(),
        premade_groups: Vec::new(),
        collected_at: Utc::now().to_rfc3339_opts(SecondsFormat::Secs, true),
    }
}

fn current_game_from_champ_select(
    phase: &'static str,
    local_puuid: &str,
    gameflow_session: Option<&Value>,
    champ_select: Option<&Value>,
    friend_ids: &HashSet<&str>,
) -> CurrentGameSnapshot {
    let mut snapshot = current_game_base_from_session(phase, local_puuid, gameflow_session);
    let ally_players = champ_select
        .and_then(|value| value.get("myTeam"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .enumerate()
                .filter_map(|(index, item)| {
                    current_game_player_from_value(
                        item,
                        "TEAM-100",
                        "ally",
                        index,
                        local_puuid,
                        friend_ids,
                    )
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let enemy_players = champ_select
        .and_then(|value| value.get("theirTeam"))
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .enumerate()
                .filter_map(|(index, item)| {
                    current_game_player_from_value(
                        item,
                        "TEAM-200",
                        "enemy",
                        index,
                        local_puuid,
                        friend_ids,
                    )
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    snapshot.teams = vec![
        CurrentGameTeam {
            id: "TEAM-100".to_owned(),
            name: "我方".to_owned(),
            side: "ally".to_owned(),
            players: ally_players,
        },
        CurrentGameTeam {
            id: "TEAM-200".to_owned(),
            name: "敌方".to_owned(),
            side: "enemy".to_owned(),
            players: enemy_players,
        },
    ]
    .into_iter()
    .filter(|team| !team.players.is_empty())
    .collect();
    apply_premade_groups(&mut snapshot);
    snapshot
}

async fn fetch_current_game_identity_snapshot(
    client: &Client,
    connection: &LcuConnection,
) -> Result<CurrentGameSnapshot, BridgeError> {
    let (identity, phase_raw, gameflow_session) = tokio::join!(
        load_identity_context(client, connection),
        fetch_gameflow_phase(client, connection),
        lcu_get::<Value>(client, connection, "/lol-gameflow/v1/session"),
    );
    let (summoner, friends) = identity?;
    let phase_raw = phase_raw.unwrap_or_else(|_| "None".to_owned());
    let phase = normalize_phase(&phase_raw);
    let gameflow_session = gameflow_session.ok();
    let friend_ids = friends
        .iter()
        .map(|friend| friend.id.as_str())
        .collect::<HashSet<_>>();

    let mut snapshot = match phase {
        "champ-select" => {
            let champ_select = lcu_get::<Value>(client, connection, "/lol-champ-select/v1/session")
                .await
                .ok();
            current_game_from_champ_select(
                phase,
                &summoner.puuid,
                gameflow_session.as_ref(),
                champ_select.as_ref(),
                &friend_ids,
            )
        }
        "game-start" | "in-game" => current_game_from_gameflow(
            phase,
            &summoner.puuid,
            gameflow_session.as_ref(),
            &friend_ids,
        ),
        "lobby" => current_game_from_lobby(phase, &summoner.puuid, client, connection, &friend_ids)
            .await
            .unwrap_or_else(|| empty_current_game_snapshot(phase, &summoner.puuid)),
        _ => empty_current_game_snapshot(phase, &summoner.puuid),
    };
    snapshot.region = connection.region.clone();
    snapshot.platform_id = current_connection_platform(connection);
    resolve_current_game_player_identities(
        client,
        connection,
        &mut snapshot,
        &summoner.puuid,
        &friend_ids,
    )
    .await;
    for player in snapshot.teams.iter_mut().flat_map(|team| team.players.iter_mut()) {
        // 从当前本地房间/对局解析出的玩家均归属于该大区平台。
        if player.platform_id.is_none() {
            player.platform_id = snapshot.platform_id.clone();
        }
        if player.region.is_none() {
            player.region = snapshot.region.clone();
        }
    }
    Ok(snapshot)
}

fn current_game_from_gameflow(
    phase: &'static str,
    local_puuid: &str,
    gameflow_session: Option<&Value>,
    friend_ids: &HashSet<&str>,
) -> CurrentGameSnapshot {
    let mut snapshot = current_game_base_from_session(phase, local_puuid, gameflow_session);
    let game_data = gameflow_session.and_then(|value| value.get("gameData"));
    let teams = [
        ("TEAM-100", "蓝色方", "blue", "teamOne"),
        ("TEAM-200", "红色方", "red", "teamTwo"),
    ]
    .into_iter()
    .filter_map(|(id, name, side, field)| {
        let players = game_data
            .and_then(|value| value.get(field))
            .and_then(Value::as_array)?
            .iter()
            .enumerate()
            .filter_map(|(index, item)| {
                current_game_player_from_value(item, id, side, index, local_puuid, friend_ids)
            })
            .collect::<Vec<_>>();
        (!players.is_empty()).then(|| CurrentGameTeam {
            id: id.to_owned(),
            name: name.to_owned(),
            side: side.to_owned(),
            players,
        })
    })
    .collect::<Vec<_>>();
    snapshot.teams = teams;
    apply_premade_groups(&mut snapshot);
    snapshot
}

async fn current_game_from_lobby(
    phase: &'static str,
    local_puuid: &str,
    client: &Client,
    connection: &LcuConnection,
    friend_ids: &HashSet<&str>,
) -> Option<CurrentGameSnapshot> {
    let lobby = lcu_get::<Value>(client, connection, "/lol-lobby/v2/lobby")
        .await
        .ok()?;
    let members = lobby.get("members")?.as_array()?;
    let mut snapshot = current_game_base_from_session(phase, local_puuid, None);
    snapshot.queue_id = lobby
        .get("gameConfig")
        .and_then(|value| int_field(value, "queueId"));
    snapshot.teams = vec![CurrentGameTeam {
        id: "LOBBY".to_owned(),
        name: "房间".to_owned(),
        side: "lobby".to_owned(),
        players: members
            .iter()
            .enumerate()
            .filter_map(|(index, item)| {
                current_game_player_from_value(
                    item,
                    "LOBBY",
                    "lobby",
                    index,
                    local_puuid,
                    friend_ids,
                )
            })
            .collect(),
    }];
    snapshot.teams.retain(|team| !team.players.is_empty());
    apply_premade_groups(&mut snapshot);
    Some(snapshot)
}

async fn fetch_friend_profiles(
    client: &Client,
    connection: &LcuConnection,
) -> Result<Vec<FriendProfile>, BridgeError> {
    let friends: Vec<Value> = lcu_get(client, connection, "/lol-chat/v1/friends").await?;
    Ok(friends
        .into_iter()
        .filter_map(|friend| normalize_friend_profile(&friend))
        .collect())
}

fn normalize_friend_profile(friend: &Value) -> Option<FriendProfile> {
    let id = string_field(friend, "puuid").or_else(|| string_field(friend, "id"))?;
    let game_name = string_field(friend, "gameName")
        .or_else(|| string_field(friend, "name"))
        .unwrap_or_else(|| "League Friend".to_owned());
    Some(FriendProfile {
        id,
        game_name,
        tag_line: string_field(friend, "gameTag").or_else(|| string_field(friend, "tagLine")),
        profile_icon_id: int_field(friend, "icon").or_else(|| int_field(friend, "profileIconId")),
        availability: string_field(friend, "availability").unwrap_or_default(),
        game_status: string_field(friend, "gameStatus").unwrap_or_default(),
        is_current_user: false,
    })
}

fn current_game_player_from_value(
    value: &Value,
    team_id: &str,
    side: &str,
    index: usize,
    local_puuid: &str,
    friend_ids: &HashSet<&str>,
) -> Option<CurrentGamePlayer> {
    let nested_player = value.get("player").or_else(|| value.get("playerInfo"));
    let summoner_id = int_field(value, "summonerId")
        .or_else(|| int_field(value, "summoner_id"))
        .or_else(|| nested_player.and_then(|player| int_field(player, "summonerId")))
        .or_else(|| nested_player.and_then(|player| int_field(player, "summoner_id")));
    // 只用 LCU 明确公开的 PUUID 查询战绩，匿名标识只保留英雄槽位。
    let raw_puuid = non_empty_string_field(value, "puuid")
        .or_else(|| nested_player.and_then(|player| non_empty_string_field(player, "puuid")))
        .filter(|puuid| is_resolved_public_puuid(puuid));
    let shows_champion = ["championId", "championPickIntent"].iter()
        .any(|field| int_field(value, field).is_some_and(|id| id > 0));
    if raw_puuid.is_none() && summoner_id.is_none() && !shows_champion {
        return None;
    }
    let puuid = raw_puuid.unwrap_or_else(|| format!("unknown-{team_id}-{index}"));
    let raw_name = string_field(value, "gameName")
        .or_else(|| string_field(value, "riotIdGameName"))
        .or_else(|| string_field(value, "summonerName"))
        .or_else(|| string_field(value, "displayName"))
        .or_else(|| nested_player.and_then(|player| string_field(player, "gameName")))
        .or_else(|| nested_player.and_then(|player| string_field(player, "riotIdGameName")))
        .or_else(|| nested_player.and_then(|player| string_field(player, "summonerName")));
    let game_name = raw_name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| "未知玩家".to_owned());
    let tag_line = string_field(value, "tagLine")
        .or_else(|| string_field(value, "gameTag"))
        .or_else(|| string_field(value, "riotIdTagline"))
        .or_else(|| nested_player.and_then(|player| string_field(player, "tagLine")))
        .or_else(|| nested_player.and_then(|player| string_field(player, "gameTag")))
        .or_else(|| nested_player.and_then(|player| string_field(player, "riotIdTagline")));
    let spell_ids = ["spell1Id", "spell2Id"]
        .into_iter()
        .filter_map(|field| int_field(value, field))
        .filter(|spell_id| *spell_id > 0)
        .collect::<Vec<_>>();
    let perks_value = value
        .get("perks")
        .or_else(|| nested_player.and_then(|player| player.get("perks")));
    let mut perk_ids = int_array_field(value, "perkIds");
    if perk_ids.is_empty() {
        if let Some(perks_value) = perks_value {
            perk_ids = int_array_field(perks_value, "perkIds");
        }
    }
    let primary_style_id = int_field(value, "primaryStyleId")
        .or_else(|| int_field(value, "perkPrimaryStyle"))
        .or_else(|| int_field(value, "perkStyle"))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "primaryStyleId")))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "perkPrimaryStyle")))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "perkStyle")))
        .filter(|style_id| *style_id > 0);
    let sub_style_id = int_field(value, "subStyleId")
        .or_else(|| int_field(value, "perkSubStyle"))
        .or_else(|| int_field(value, "perkSubStyleId"))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "subStyleId")))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "perkSubStyle")))
        .or_else(|| perks_value.and_then(|perks| int_field(perks, "perkSubStyleId")))
        .filter(|style_id| *style_id > 0);
    let raw_position = string_field(value, "assignedPosition")
        .or_else(|| string_field(value, "teamPosition"))
        .or_else(|| string_field(value, "individualPosition"))
        .or_else(|| string_field(value, "selectedPosition"))
        .or_else(|| string_field(value, "position"));
    let position = raw_position.and_then(|position| {
        let normalized = normalize_role_position(&position, &[]);
        (!normalized.is_empty() && normalized != "NONE").then_some(normalized)
    });
    let premade_key = string_or_number_field(value, "teamParticipantId")
        .or_else(|| string_or_number_field(value, "partyId"))
        .or_else(|| string_or_number_field(value, "premadeKey"))
        .filter(|key| key != "0" && key != "-1" && !key.trim().is_empty());
    Some(CurrentGamePlayer {
        platform_id: player_platform_from_value(value)
            .or_else(|| nested_player.and_then(player_platform_from_value)),
        region: string_field(value, "region")
            .or_else(|| nested_player.and_then(|player| string_field(player, "region"))),
        puuid: puuid.clone(),
        summoner_id,
        game_name,
        tag_line,
        summoner_level: int_field(value, "summonerLevel")
            .or_else(|| int_field(value, "level"))
            .or_else(|| nested_player.and_then(|player| int_field(player, "summonerLevel")))
            .or_else(|| nested_player.and_then(|player| int_field(player, "level"))),
        profile_icon_id: int_field(value, "profileIconId")
            .or_else(|| int_field(value, "profileIcon"))
            .or_else(|| nested_player.and_then(|player| int_field(player, "profileIconId")))
            .or_else(|| nested_player.and_then(|player| int_field(player, "profileIcon"))),
        // 选人阶段点击英雄时会先更新 championPickIntent，
        // 锁定后才会提交到 selectedChampionId；优先读取实时预选意图，
        // 以使浮层跟随玩家当前的选择。
        champion_id: ["championPickIntent", "selectedChampionId", "championId"]
            .into_iter()
            .find_map(|field| int_field(value, field).filter(|champion_id| *champion_id > 0)),
        spell_ids,
        perk_ids,
        primary_style_id,
        sub_style_id,
        position,
        team_id: team_id.to_owned(),
        participant_id: int_field(value, "cellId").or_else(|| int_field(value, "participantId")),
        premade_key: premade_key.map(|key| format!("{side}:{key}")),
        premade_group_id: None,
        is_current_user: puuid == local_puuid,
        is_friend: friend_ids.contains(puuid.as_str()),
        privacy: CareerPrivacy::Unknown,
        stats: None,
        encounter_info: None,
    })
}

async fn resolve_current_game_player_identities(
    client: &Client,
    connection: &LcuConnection,
    snapshot: &mut CurrentGameSnapshot,
    local_puuid: &str,
    friend_ids: &HashSet<&str>,
) {
    let requests = snapshot
        .teams
        .iter()
        .enumerate()
        .flat_map(|(team_index, team)| {
            team.players
                .iter()
                .enumerate()
                .filter_map(move |(player_index, player)| {
                    if is_resolved_public_puuid(&player.puuid)
                        && player.game_name != "未知玩家"
                        && player.profile_icon_id.is_some()
                    {
                        return None;
                    }
                    if is_resolved_public_puuid(&player.puuid) {
                        return Some((
                            team_index,
                            player_index,
                            format!("/lol-summoner/v2/summoners/puuid/{}", player.puuid),
                        ));
                    }
                    player.summoner_id.map(|summoner_id| {
                        (
                            team_index,
                            player_index,
                            format!("/lol-summoner/v1/summoners/{summoner_id}"),
                        )
                    })
                })
        })
        .collect::<Vec<_>>();
    if requests.is_empty() {
        return;
    }

    let resolved = stream::iter(requests.into_iter())
        .map(|(team_index, player_index, path)| {
            let client = client.clone();
            let connection = connection.clone();
            async move {
                lcu_get::<LcuSummoner>(&client, &connection, &path)
                    .await
                    .ok()
                    .filter(|summoner| !summoner.puuid.is_empty())
                    .map(|summoner| (team_index, player_index, summoner))
            }
        })
        .buffer_unordered(6)
        .filter_map(|entry| async move { entry })
        .collect::<Vec<_>>()
        .await;

    for (team_index, player_index, summoner) in resolved {
        let Some(player) = snapshot
            .teams
            .get_mut(team_index)
            .and_then(|team| team.players.get_mut(player_index))
        else {
            continue;
        };
        player.puuid = summoner.puuid.clone();
        player.game_name = normalized_summoner_name(&summoner);
        player.tag_line = summoner.tag_line;
        player.profile_icon_id = summoner
            .profile_icon_id
            .map(i64::from)
            .or(player.profile_icon_id);
        player.summoner_level = summoner
            .summoner_level
            .map(i64::from)
            .or(player.summoner_level);
        player.is_current_user = player.puuid == local_puuid;
        player.is_friend = friend_ids.contains(player.puuid.as_str());
        player.privacy = normalize_career_privacy(summoner.privacy.as_deref());
    }
    apply_premade_groups(snapshot);
}

fn apply_premade_groups(snapshot: &mut CurrentGameSnapshot) {
    let mut grouped: HashMap<(String, String), Vec<String>> = HashMap::new();
    for team in &snapshot.teams {
        for player in &team.players {
            if let Some(key) = &player.premade_key {
                grouped
                    .entry((team.id.clone(), key.clone()))
                    .or_default()
                    .push(player.puuid.clone());
            }
        }
    }
    let mut groups = grouped
        .into_iter()
        .filter_map(|((team_id, _), mut player_puuids)| {
            player_puuids.sort();
            player_puuids.dedup();
            (player_puuids.len() > 1).then_some((team_id, player_puuids))
        })
        .collect::<Vec<_>>();
    groups.sort_by(|left, right| {
        right.1.len().cmp(&left.1.len())
            .then(left.0.cmp(&right.0))
            .then(left.1.cmp(&right.1))
    });

    let mut group_id_by_puuid = HashMap::new();
    snapshot.premade_groups = groups
        .into_iter()
        .enumerate()
        .map(|(index, (team_id, player_puuids))| {
            let id = char::from(b'A' + u8::try_from(index).unwrap_or_default()).to_string();
            for puuid in &player_puuids {
                group_id_by_puuid.insert(puuid.clone(), id.clone());
            }
            CurrentGamePremadeGroup {
                id,
                team_id,
                source: "party",
                player_puuids,
            }
        })
        .collect();
    for team in &mut snapshot.teams {
        for player in &mut team.players {
            player.premade_group_id = group_id_by_puuid.get(&player.puuid).cloned();
        }
    }
}

async fn attach_current_game_stats(
    client: &Client,
    connection: &LcuConnection,
    snapshot: &mut CurrentGameSnapshot,
    match_count: usize,
) {
    let mut seen = HashSet::new();
    let puuids = snapshot
        .teams
        .iter()
        .flat_map(|team| team.players.iter())
        .filter(|player| {
            is_resolved_public_puuid(&player.puuid) && seen.insert(player.puuid.clone())
        })
        .map(|player| player.puuid.clone())
        .collect::<Vec<_>>();
    let stats = stream::iter(puuids.into_iter())
        .map(|puuid| {
            let client = client.clone();
            let connection = connection.clone();
            async move {
                let matches = fetch_match_summaries_range(
                    &client,
                    &connection,
                    &puuid,
                    0,
                    match_count.saturating_sub(1),
                    None,
                )
                .await
                .ok()?;
                let stats = current_game_player_stats(&matches)?;
                Some((puuid, stats))
            }
        })
        .buffer_unordered(3)
        .filter_map(|entry| async move { entry })
        .collect::<HashMap<_, _>>()
        .await;
    for team in &mut snapshot.teams {
        for player in &mut team.players {
            player.stats = stats.get(&player.puuid).cloned();
        }
    }
}

fn current_game_player_stats(matches: &[RecentMatch]) -> Option<CurrentGamePlayerStats> {
    if matches.is_empty() {
        return None;
    }
    let eligible: Vec<_> = matches
        .iter()
        .filter(|item| {
            item.win_result.is_none()
                && (item.game_type.is_empty() || item.game_type == "MATCHED_GAME")
                && !matches!(item.queue_category, Some("bot" | "practice" | "custom"))
        })
        .collect();
    let games = eligible.len();
    let wins = eligible.iter().filter(|match_item| match_item.win).count();
    let sum_i64 =
        |selector: fn(&RecentMatch) -> i64| -> i64 { eligible.iter().copied().map(selector).sum() };
    let average = |value: i64| value as f64 / games.max(1) as f64;
    let kills = sum_i64(|match_item| match_item.kills);
    let deaths = sum_i64(|match_item| match_item.deaths);
    let assists = sum_i64(|match_item| match_item.assists);
    let champions = current_game_champion_usage(
        eligible
            .iter()
            .map(|match_item| (match_item.champion_id, match_item.win)),
    );
    Some(CurrentGamePlayerStats {
        games,
        wins,
        losses: games.saturating_sub(wins),
        win_rate: wins as f64 / games.max(1) as f64,
        average_kda: (kills + assists) as f64 / deaths.max(1) as f64,
        average_kills: average(kills),
        average_deaths: average(deaths),
        average_assists: average(assists),
        average_damage: average(sum_i64(|match_item| match_item.damage_to_champions)),
        average_gold: average(sum_i64(|match_item| match_item.gold_earned)),
        average_cs: average(sum_i64(|match_item| match_item.creep_score)),
        champions,
        recent: matches
            .iter()
            .map(|match_item| CurrentGameRecentMatch {
                game_id: match_item.game_id.clone(),
                history_source: match_item.history_source,
                champion_id: match_item.champion_id,
                queue_id: match_item.queue_id,
                game_mode: match_item.game_mode.clone(),
                game_type: match_item.game_type.clone(),
                queue_category: match_item.queue_category,
                map_id: match_item.map_id,
                subteam_placement: match_item.subteam_placement,
                team_position: match_item.team_position.clone(),
                win_result: match_item.win_result,
                win: match_item.win,
                kills: match_item.kills,
                deaths: match_item.deaths,
                assists: match_item.assists,
                damage_to_champions: match_item.damage_to_champions,
                damage_taken: match_item.damage_taken,
                healing: match_item.healing,
                kill_participation: match_item.kill_participation,
                damage_share: match_item.damage_share,
                historical_team: match_item.historical_team.clone(),
                creep_score: match_item.creep_score,
                gold_earned: match_item.gold_earned,
                duration_seconds: match_item.duration_seconds,
                vision_score: match_item.vision_score,
                solo_kills: match_item.solo_kills,
                enemy_missing_pings: match_item.enemy_missing_pings,
                spell_ids: match_item.spell_ids.clone(),
                perk_ids: match_item.perk_ids.clone(),
                primary_style_id: match_item.primary_style_id,
                sub_style_id: match_item.sub_style_id,
                started_at: match_item.started_at,
                teammate_puuids: match_item
                    .ally_roster
                    .iter()
                    .map(|entry| entry.puuid.trim())
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
                    .collect(),
                opponent_puuids: match_item
                    .enemy_roster
                    .iter()
                    .map(|entry| entry.puuid.trim())
                    .filter(|value| !value.is_empty())
                    .map(ToOwned::to_owned)
                    .collect(),
            })
            .collect(),
    })
}

fn current_game_champion_usage(
    matches: impl IntoIterator<Item = (i64, bool)>,
) -> Vec<CurrentGameChampionUsage> {
    let mut champions = HashMap::<i64, (usize, usize)>::new();
    for (champion_id, win) in matches {
        let entry = champions.entry(champion_id).or_default();
        entry.0 += 1;
        entry.1 += usize::from(win);
    }
    let mut champions = champions
        .into_iter()
        .map(|(champion_id, (games, wins))| CurrentGameChampionUsage {
            champion_id,
            games,
            wins,
        })
        .collect::<Vec<_>>();
    champions.sort_by(|left, right| {
        right
            .games
            .cmp(&left.games)
            .then(right.wins.cmp(&left.wins))
            .then(left.champion_id.cmp(&right.champion_id))
    });
    champions
}

async fn fetch_recent_matches(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
) -> Result<Vec<RecentMatch>, BridgeError> {
    fetch_match_summaries_range(client, connection, puuid, 0, 19, None).await
}

async fn fetch_match_summaries_range(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    beg_index: usize,
    end_index: usize,
    platform_id: Option<&str>,
) -> Result<Vec<RecentMatch>, BridgeError> {
    fetch_match_summaries_range_with_tag(
        client,
        connection,
        puuid,
        beg_index,
        end_index,
        platform_id,
        None,
    )
    .await
}

/** 按可选队列标签拉取战绩摘要列表，供实时对局与模拟分析优先按当前队列直查 SGP。 */
async fn fetch_match_summaries_range_with_tag(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    beg_index: usize,
    end_index: usize,
    platform_id: Option<&str>,
    queue_tag: Option<&str>,
) -> Result<Vec<RecentMatch>, BridgeError> {
    // 战绩列表仅包含 Summary 摘要数据；完整对局载荷归属
    // get_match_detail 或显式详情预取路径。
    fetch_matches_range_for_platform_with_tag(
        client,
        connection,
        puuid,
        beg_index,
        end_index,
        platform_id,
        Some(0),
        queue_tag,
        None,
    )
    .await
}

async fn fetch_matches_range_for_platform(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    beg_index: usize,
    end_index: usize,
    platform_id: Option<&str>,
    detail_limit: Option<usize>,
) -> Result<Vec<RecentMatch>, BridgeError> {
    fetch_matches_range_for_platform_with_tag(
        client,
        connection,
        puuid,
        beg_index,
        end_index,
        platform_id,
        detail_limit,
        None,
        None,
    )
    .await
}

async fn fetch_matches_range_for_platform_with_tag(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    beg_index: usize,
    end_index: usize,
    platform_id: Option<&str>,
    detail_limit: Option<usize>,
    queue_tag: Option<&str>,
    ongoing_force_refresh: Option<bool>,
) -> Result<Vec<RecentMatch>, BridgeError> {
    let count = end_index.saturating_sub(beg_index).saturating_add(1);
    let sgp_attempt = if let Some(force) = ongoing_force_refresh {
        ongoing_history_window::read(client, connection, puuid, count, platform_id, queue_tag, force).await
    } else {
        fetch_sgp_match_history_with_tag(client, connection, puuid, beg_index, count, platform_id, queue_tag).await
    };
    // 若指定队列标签直查失败（如部分非标模式不被 SGP 标签支持），先回退无标签 SGP，再按需回退本机 LCU。
    let sgp_result = match sgp_attempt {
        Ok(games) => Ok(games),
        Err(_) if queue_tag.is_some() => {
            fetch_sgp_match_history_with_tag(
                client,
                connection,
                puuid,
                beg_index,
                count,
                platform_id,
                None,
            )
            .await
        }
        Err(error) => Err(error),
    };
    let (games, summary_source) = match sgp_result {
        Ok(games) => (games, "sgp"),
        Err(sgp_error) if platform_id.is_none() => {
            let path = format!(
                "/lol-match-history/v1/products/lol/{puuid}/matches?begIndex={beg_index}&endIndex={end_index}"
            );
            let history: Value = lcu_get(client, connection, &path).await?;
            (take_history_games(history).ok_or(sgp_error)?, "lcu")
        }
        Err(error) => return Err(error),
    };

    let mut matches = stream::iter(games.into_iter().enumerate())
        .map(|(index, summary)| {
            let client = client.clone();
            let connection = connection.clone();
            let puuid = puuid.to_owned();
            async move {
                let should_load_detail = detail_limit.is_some_and(|limit| index < limit);
                let (detailed, source) = match string_or_number_field(&summary, "gameId") {
                    Some(game_id) if should_load_detail => {
                        let path = format!("/lol-match-history/v1/games/{game_id}");
                        match lcu_get::<Value>(&client, &connection, &path).await {
                            Ok(value) => (Arc::new(value), "lcu"),
                            Err(_) => (summary.clone(), summary_source),
                        }
                    }
                    Some(_) => (summary.clone(), summary_source),
                    None => (summary.clone(), summary_source),
                };
                normalize_match_with_source(&detailed, &puuid, source).map(|mut normalized| {
                    if source != "sgp" && summary_source == "sgp" {
                        apply_match_queue_metadata(&mut normalized, &summary, "sgp");
                        apply_sgp_recent_match_metadata(&mut normalized, &summary, &puuid);
                    }
                    let platform = platform_id.map(str::to_owned)
                        .or_else(|| current_connection_platform(&connection));
                    stamp_match_roster_platform(&mut normalized, platform.as_deref());
                    (index, normalized)
                })
            }
        })
        .buffer_unordered(if detail_limit.is_some_and(|limit| limit > 0) {
            CURRENT_GAME_HISTORY_CONCURRENCY
        } else {
            CURRENT_GAME_SUMMARY_CONCURRENCY
        })
        .filter_map(|entry| async move { entry })
        .collect::<Vec<_>>()
        .await;
    matches.sort_by_key(|(index, _)| *index);
    Ok(matches.into_iter().map(|(_, item)| item).collect())
}

fn normalize_role_position(raw_position: &str, item_ids: &[i64]) -> String {
    normalize_role_position_with_role(raw_position, "", item_ids)
}

fn normalize_match_position_field(raw_position: Option<String>) -> String {
    match raw_position
        .unwrap_or_default()
        .trim()
        .to_ascii_uppercase()
        .as_str()
    {
        "TOP" | "TOP_LANE" => "TOP".to_owned(),
        "JUNGLE" | "JGL" | "JUG" => "JUNGLE".to_owned(),
        "MID" | "MID_LANE" | "MIDDLE" => "MIDDLE".to_owned(),
        "BOT" | "BOT_LANE" | "BOTTOM" | "ADC" | "DUO_CARRY" => "BOTTOM".to_owned(),
        "SUPPORT" | "DUO_SUPPORT" | "UTILITY" => "UTILITY".to_owned(),
        _ => String::new(),
    }
}

fn participant_team_position(participant: &Value, stats: &Value, source: &'static str) -> String {
    let raw = string_field(participant, "teamPosition")
        .or_else(|| string_field(stats, "teamPosition"))
        .or_else(|| {
            (source == "sgp")
                .then(|| string_field(participant, "position"))
                .flatten()
        });
    normalize_match_position_field(raw)
}

fn normalize_role_position_with_role(
    raw_position: &str,
    raw_role: &str,
    item_ids: &[i64],
) -> String {
    let normalized = match raw_position.to_ascii_uppercase().as_str() {
        "MID" => "MIDDLE".to_owned(),
        "BOT" | "DUO_CARRY" => "BOTTOM".to_owned(),
        "SUPPORT" | "DUO_SUPPORT" => "UTILITY".to_owned(),
        "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY" => raw_position.to_ascii_uppercase(),
        _ => raw_position.to_owned(),
    };
    let normalized_role = match raw_role.to_ascii_uppercase().as_str() {
        "DUO_SUPPORT" | "SUPPORT" | "UTILITY" => Some("UTILITY"),
        "DUO_CARRY" | "BOT" | "BOTTOM" => Some("BOTTOM"),
        "MID" | "MIDDLE" => Some("MIDDLE"),
        "TOP" => Some("TOP"),
        "JUNGLE" => Some("JUNGLE"),
        _ => None,
    };
    if normalized == "BOTTOM" && normalized_role == Some("UTILITY") {
        return "UTILITY".to_owned();
    }
    let role_quest_position = role_quest_position_from_items(item_ids);
    if normalized == "BOTTOM" && role_quest_position == Some("UTILITY") {
        return "UTILITY".to_owned();
    }
    if matches!(
        normalized.as_str(),
        "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY"
    ) && normalized_role.is_some_and(|position| position != normalized)
        && role_quest_position == normalized_role
    {
        return normalized_role.unwrap_or_default().to_owned();
    }
    if matches!(
        normalized.as_str(),
        "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY"
    ) && role_quest_position.is_some_and(|position| position != normalized)
        && normalized_role.is_none()
    {
        return role_quest_position.unwrap_or_default().to_owned();
    }
    if matches!(
        normalized.as_str(),
        "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY"
    ) {
        return normalized;
    }
    normalized_role
        .map(str::to_owned)
        .or_else(|| role_quest_position.map(str::to_owned))
        .unwrap_or(normalized)
}

fn role_quest_position_from_items(item_ids: &[i64]) -> Option<&'static str> {
    item_ids.iter().find_map(|item_id| match item_id {
        1200 | 1220 | 1221 | 1222 => Some("TOP"),
        1201 | 1206 => Some("MIDDLE"),
        1202 | 1207 => Some("BOTTOM"),
        1203 | 1208 => Some("UTILITY"),
        1204 | 1205 | 1209 | 1210 | 1211 => Some("JUNGLE"),
        _ => None,
    })
}

struct SgpParticipantPatch {
    participant_id: Option<i64>,
    puuid: Option<String>,
    team_position: String,
    role_bound_item: Option<i64>,
    player_subteam_id: Option<i64>,
    subteam_placement: Option<i64>,
    spell1_id: Option<i64>,
    spell2_id: Option<i64>,
    augments: Vec<(String, i64)>,
}

fn sgp_participants(value: &Value) -> Option<Vec<Value>> {
    decode_sgp_json_payload(value).get("participants").and_then(Value::as_array).cloned()
}

fn apply_sgp_participant_fields_to_game(game: &mut Value, sgp_detail: &Value) {
    let Some(sgp_participants) = sgp_participants(sgp_detail) else {
        return;
    };
    let identity_puuids = game
        .get("participantIdentities")
        .and_then(Value::as_array)
        .map(|identities| {
            identities
                .iter()
                .filter_map(|identity| {
                    let participant_id = int_field(identity, "participantId")?;
                    let puuid = identity
                        .get("player")
                        .and_then(|player| non_empty_string_field(player, "puuid"))?;
                    Some((participant_id, puuid))
                })
                .collect::<HashMap<_, _>>()
        })
        .unwrap_or_default();
    let patches = sgp_participants
        .iter()
        .map(|participant| SgpParticipantPatch {
            participant_id: int_field(participant, "participantId"),
            puuid: non_empty_string_field(participant, "puuid"),
            team_position: normalize_match_position_field(
                string_field(participant, "teamPosition")
                    .or_else(|| string_field(participant, "position")),
            ),
            role_bound_item: int_field(participant, "roleBoundItem").filter(|item_id| *item_id > 0),
            player_subteam_id: int_field(participant, "playerSubteamId"),
            subteam_placement: int_field(participant, "subteamPlacement"),
            spell1_id: int_field(participant, "spell1Id"),
            spell2_id: int_field(participant, "spell2Id"),
            augments: (1..=6)
                .filter_map(|index| {
                    player_augment_id(participant, participant, index)
                        .map(|id| (format!("playerAugment{index}"), id))
                })
                .collect(),
        })
        .collect::<Vec<_>>();
    let Some(participants) = game.get_mut("participants").and_then(Value::as_array_mut) else {
        return;
    };
    for participant in participants {
        let participant_id = int_field(participant, "participantId");
        let puuid = non_empty_string_field(participant, "puuid")
            .or_else(|| participant_id.and_then(|id| identity_puuids.get(&id).cloned()));
        let Some(patch) = patches.iter().find(|patch| {
            patch.participant_id.is_some() && patch.participant_id == participant_id
                || patch
                    .puuid
                    .as_ref()
                    .is_some_and(|candidate| puuid.as_ref() == Some(candidate))
        }) else {
            continue;
        };
        let Some(object) = participant.as_object_mut() else {
            continue;
        };
        if !patch.team_position.is_empty() {
            object.insert(
                "teamPosition".to_owned(),
                Value::String(patch.team_position.clone()),
            );
        }
        if let Some(role_bound_item) = patch.role_bound_item {
            insert_participant_number(object, "roleBoundItem", role_bound_item);
        }
        if let Some(player_subteam_id) = patch.player_subteam_id {
            insert_participant_number(object, "playerSubteamId", player_subteam_id);
        }
        if let Some(subteam_placement) = patch.subteam_placement {
            insert_participant_number(object, "subteamPlacement", subteam_placement);
        }
        if let Some(spell1_id) = patch.spell1_id {
            insert_participant_number(object, "spell1Id", spell1_id);
        }
        if let Some(spell2_id) = patch.spell2_id {
            insert_participant_number(object, "spell2Id", spell2_id);
        }
        for (key, augment_id) in &patch.augments {
            insert_participant_number(object, key, *augment_id);
        }
    }
}

fn insert_participant_number(object: &mut serde_json::Map<String, Value>, key: &str, value: i64) {
    object.insert(key.to_owned(), Value::Number(value.into()));
    let stats = object
        .entry("stats")
        .or_insert_with(|| serde_json::json!({}));
    if !stats.is_object() {
        *stats = serde_json::json!({});
    }
    if let Some(stats_object) = stats.as_object_mut() {
        stats_object.insert(key.to_owned(), Value::Number(value.into()));
    }
}

fn participant_team_id(participant: &Value, stats: &Value) -> Option<i64> {
    int_field(participant, "teamId").or_else(|| int_field(stats, "teamId"))
}

fn participant_player_subteam_id(participant: &Value, stats: &Value) -> Option<i64> {
    int_field(participant, "playerSubteamId").or_else(|| int_field(stats, "playerSubteamId"))
}

fn participant_subteam_placement(participant: &Value, stats: &Value) -> Option<i64> {
    int_field(participant, "subteamPlacement").or_else(|| int_field(stats, "subteamPlacement"))
}

fn match_team_identifier(
    is_cherry_subteam: bool,
    team_id: Option<i64>,
    player_subteam_id: Option<i64>,
) -> String {
    if is_cherry_subteam {
        format!("CHERRY-{}", player_subteam_id.unwrap_or_default())
    } else {
        format!("TEAM-{}", team_id.unwrap_or_default())
    }
}

fn participant_team_identifier(
    participant: &Value,
    stats: &Value,
    is_cherry_subteam: bool,
) -> String {
    match_team_identifier(
        is_cherry_subteam,
        participant_team_id(participant, stats),
        participant_player_subteam_id(participant, stats),
    )
}

fn game_mode_mutators(value: &Value) -> Option<Vec<String>> {
    value
        .get("gameModeMutators")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.as_str().map(str::to_owned))
                .collect::<Vec<_>>()
        })
}

#[cfg(test)]
mod current_game_player_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn keeps_recent_usage_for_all_champions_in_the_summary_window() {
        let matches = (1_i64..=12).flat_map(|champion_id| {
            [(champion_id, true), (champion_id, false)]
        });

        let champions = current_game_champion_usage(matches);

        assert_eq!(champions.len(), 12);
        assert_eq!(champions[0].champion_id, 1);
        assert_eq!(champions[0].games, 2);
        assert_eq!(champions[0].wins, 1);
        assert_eq!(champions[11].champion_id, 12);
    }

    #[test]
    fn selected_champion_id_is_used_when_champion_id_is_not_locked() {
        let player = current_game_player_from_value(
            &json!({
                "puuid": "player-puuid",
                "gameName": "Akari",
                "profileIconId": 1,
                "championId": 0,
                "selectedChampionId": 777,
                "championPickIntent": 0
            }),
            "TEAM-100",
            "ally",
            0,
            "local-puuid",
            &HashSet::new(),
        )
        .expect("champ-select player should be readable");

        assert_eq!(player.champion_id, Some(777));
    }

    #[test]
    fn champion_pick_intent_wins_over_a_stale_champion_id() {
        let player = current_game_player_from_value(
            &json!({
                "puuid": "player-puuid",
                "gameName": "Akari",
                "profileIconId": 1,
                "championId": 111,
                "selectedChampionId": 111,
                "championPickIntent": 145
            }),
            "TEAM-100",
            "ally",
            0,
            "local-puuid",
            &HashSet::new(),
        )
        .expect("champ-select player should be readable");

        assert_eq!(player.champion_id, Some(145));
    }
}

fn roster_player_from_participant(
    candidate: &Value,
    identities: Option<&Vec<Value>>,
    source: &'static str,
    is_cherry_subteam: bool,
) -> MatchRosterPlayer {
    let participant_id = int_field(candidate, "participantId");
    let player = identities
        .and_then(|items| {
            items
                .iter()
                .find(|identity| int_field(identity, "participantId") == participant_id)
        })
        .and_then(|identity| identity.get("player"));
    let game_name = player
        .and_then(|value| string_field(value, "gameName"))
        .or_else(|| player.and_then(|value| string_field(value, "riotIdGameName")))
        .or_else(|| player.and_then(|value| string_field(value, "summonerName")))
        .or_else(|| string_field(candidate, "gameName"))
        .or_else(|| string_field(candidate, "riotIdGameName"))
        .or_else(|| string_field(candidate, "summonerName"))
        .unwrap_or_else(|| "未知玩家".to_owned());
    let puuid = player
        .and_then(|value| string_field(value, "puuid"))
        .or_else(|| string_field(candidate, "puuid"))
        .unwrap_or_default();
    let tag_line = player
        .and_then(|value| string_field(value, "tagLine"))
        .or_else(|| player.and_then(|value| string_field(value, "gameTag")))
        .or_else(|| player.and_then(|value| string_field(value, "riotIdTagline")))
        .or_else(|| string_field(candidate, "tagLine"))
        .or_else(|| string_field(candidate, "gameTag"))
        .or_else(|| string_field(candidate, "riotIdTagline"));
    let profile_icon_id = player
        .and_then(|value| int_field(value, "profileIcon"))
        .or_else(|| player.and_then(|value| int_field(value, "profileIconId")))
        .or_else(|| int_field(candidate, "profileIcon"))
        .or_else(|| int_field(candidate, "profileIconId"));
    let candidate_stats = candidate.get("stats").unwrap_or(candidate);
    let team_position = participant_team_position(candidate, candidate_stats, source);
    let team_id = participant_team_id(candidate, candidate_stats);
    let player_subteam_id = participant_player_subteam_id(candidate, candidate_stats);
    let subteam_placement = participant_subteam_placement(candidate, candidate_stats);
    let team_identifier =
        participant_team_identifier(candidate, candidate_stats, is_cherry_subteam);
    MatchRosterPlayer {
        platform_id: player.and_then(player_platform_from_value)
            .or_else(|| player_platform_from_value(candidate)),
        region: player.and_then(|value| string_field(value, "region"))
            .or_else(|| string_field(candidate, "region")),
        participant_id,
        champion_id: int_field(candidate, "championId").unwrap_or_default(),
        puuid,
        game_name,
        tag_line,
        profile_icon_id,
        team_position: (!team_position.is_empty()).then_some(team_position),
        team_id,
        player_subteam_id,
        subteam_placement,
        team_identifier: Some(team_identifier),
    }
}

fn arena_roster_teams(
    participants: &[Value],
    identities: Option<&Vec<Value>>,
    source: &'static str,
    is_cherry_subteam: bool,
) -> Vec<MatchRosterTeam> {
    if !is_cherry_subteam {
        return Vec::new();
    }
    let mut grouped: HashMap<String, MatchRosterTeam> = HashMap::new();
    for candidate in participants {
        let stats = candidate.get("stats").unwrap_or(candidate);
        let team_id = participant_team_id(candidate, stats);
        let player_subteam_id = participant_player_subteam_id(candidate, stats);
        let subteam_placement = participant_subteam_placement(candidate, stats);
        let team_identifier = match_team_identifier(true, team_id, player_subteam_id);
        let entry = grouped
            .entry(team_identifier.clone())
            .or_insert_with(|| MatchRosterTeam {
                team_identifier: team_identifier.clone(),
                team_id,
                player_subteam_id,
                subteam_placement,
                players: Vec::new(),
            });
        if entry.subteam_placement.is_none() {
            entry.subteam_placement = subteam_placement;
        }
        entry.players.push(roster_player_from_participant(
            candidate, identities, source, true,
        ));
    }
    let mut teams = grouped.into_values().collect::<Vec<_>>();
    for team in &mut teams {
        team.players
            .sort_by_key(|player| player.participant_id.unwrap_or(i64::MAX));
    }
    teams.sort_by(|left, right| {
        left.subteam_placement
            .unwrap_or(i64::MAX)
            .cmp(&right.subteam_placement.unwrap_or(i64::MAX))
            .then_with(|| left.team_identifier.cmp(&right.team_identifier))
    });
    teams
}
