#[cfg(test)]
fn normalize_match(game: &Value, puuid: &str) -> Option<RecentMatch> {
    normalize_match_with_source(game, puuid, "lcu")
}

fn normalize_match_with_source(
    game: &Value,
    puuid: &str,
    source: &'static str,
) -> Option<RecentMatch> {
    let identities = game.get("participantIdentities").and_then(Value::as_array);
    let participant_id = identities.and_then(|identities| {
        identities.iter().find_map(|identity| {
            let player = identity.get("player")?;
            let matches_puuid =
                string_field(player, "puuid").is_some_and(|candidate| candidate == puuid);
            matches_puuid
                .then(|| int_field(identity, "participantId"))
                .flatten()
        })
    });
    let participants = game.get("participants").and_then(Value::as_array)?;
    let participant = participant_id
        .and_then(|id| {
            participants
                .iter()
                .find(|item| int_field(item, "participantId") == Some(id))
        })
        .or_else(|| {
            participants
                .iter()
                .find(|item| string_field(item, "puuid").is_some_and(|value| value == puuid))
        })?;
    let stats = participant.get("stats").unwrap_or(participant);
    let perk_stats = normalized_match_perk_stats(participant);
    let game_mode = string_field(game, "gameMode").unwrap_or_default();
    let is_cherry_subteam = game_mode.eq_ignore_ascii_case("CHERRY");
    let team_id = participant_team_id(participant, stats);
    let player_subteam_id = participant_player_subteam_id(participant, stats);
    let subteam_placement = participant_subteam_placement(participant, stats);
    let team_identifier = match_team_identifier(is_cherry_subteam, team_id, player_subteam_id);
    let team_kills = participants
        .iter()
        .filter(|candidate| {
            let candidate_stats = candidate.get("stats").unwrap_or(candidate);
            participant_team_identifier(candidate, candidate_stats, is_cherry_subteam)
                == team_identifier
        })
        .map(|candidate| {
            let candidate_stats = candidate.get("stats").unwrap_or(candidate);
            int_field(candidate_stats, "kills").unwrap_or_default()
        })
        .sum::<i64>();
    let team_damage = participants
        .iter()
        .filter(|candidate| {
            let candidate_stats = candidate.get("stats").unwrap_or(candidate);
            participant_team_identifier(candidate, candidate_stats, is_cherry_subteam)
                == team_identifier
        })
        .map(|candidate| {
            let candidate_stats = candidate.get("stats").unwrap_or(candidate);
            int_field(candidate_stats, "totalDamageDealtToChampions").unwrap_or_default()
        })
        .sum::<i64>();
    let highlight_tags = Some(build_match_highlight_tags(
        game, participant, participants, &team_identifier, team_kills, is_cherry_subteam,
    ));
    let champion_ids_for_team = |same_team: bool| {
        participants
            .iter()
            .filter(|candidate| {
                let candidate_stats = candidate.get("stats").unwrap_or(candidate);
                let candidate_team_identifier =
                    participant_team_identifier(candidate, candidate_stats, is_cherry_subteam);
                if same_team {
                    candidate_team_identifier == team_identifier
                } else {
                    candidate_team_identifier != team_identifier
                }
            })
            .filter_map(|candidate| int_field(candidate, "championId"))
            .collect::<Vec<_>>()
    };
    let roster_for_team = |same_team: bool| {
        participants
            .iter()
            .filter(|candidate| {
                let candidate_stats = candidate.get("stats").unwrap_or(candidate);
                let candidate_team_identifier =
                    participant_team_identifier(candidate, candidate_stats, is_cherry_subteam);
                if same_team {
                    candidate_team_identifier == team_identifier
                } else {
                    candidate_team_identifier != team_identifier
                }
            })
            .map(|candidate| {
                roster_player_from_participant(candidate, identities, source, is_cherry_subteam)
            })
            .collect::<Vec<_>>()
    };
    let role_bound_item = int_field(participant, "roleBoundItem")
        .or_else(|| int_field(stats, "roleBoundItem"))
        .filter(|item_id| *item_id > 0)
        .unwrap_or_default();
    let mut item_slots = (0..=6)
        .filter_map(|index| {
            int_field(stats, &format!("item{index}"))
                .filter(|item_id| *item_id > 0)
                .map(|item_id| MatchItemSlot {
                    item_id,
                    slot_index: index,
                })
        })
        .collect::<Vec<_>>();
    if role_bound_item > 0 {
        item_slots.push(MatchItemSlot {
            item_id: role_bound_item,
            slot_index: 7,
        });
    }
    let item_ids = item_slots
        .iter()
        .filter(|slot| slot.slot_index <= 6)
        .map(|slot| slot.item_id)
        .collect::<Vec<_>>();

    let queue_id = int_field(game, "queueId")
        .or_else(|| int_field(game, "gameQueueConfigId"))
        .or_else(|| queue_value(game).and_then(|queue| int_field(queue, "id")))
        .unwrap_or_default();
    let map_id = int_field(game, "mapId").unwrap_or_default();
    let game_type = string_field(game, "gameType").unwrap_or_default();
    let queue_name = match_queue_name(game);
    let queue_description = match_queue_description(game);
    let game_type_config_id = match_game_type_config_id(game);
    let queue_category = classify_queue(
        queue_id,
        map_id,
        &game_mode,
        &game_type,
        queue_name.as_deref(),
        queue_description.as_deref(),
        game_type_config_id,
    );
    let queue_ranked = queue_category == "ranked";
    let queue_source = if queue_name.is_some() || queue_description.is_some() {
        source
    } else if queue_category != "unknown" {
        "fallback"
    } else {
        source
    };

    Some(RecentMatch {
        game_id: string_or_number_field(game, "gameId")?,
        history_source: source,
        queue_id,
        queue_name,
        queue_description,
        queue_category: Some(queue_category),
        queue_ranked: Some(queue_ranked),
        queue_source: Some(queue_source),
        game_type_config_id,
        map_id,
        game_mode,
        is_two_team: !is_cherry_subteam,
        is_cherry_subteam,
        game_mode_mutators: game_mode_mutators(game),
        game_type,
        team_position: participant_team_position(participant, stats, source),
        champion_id: int_field(participant, "championId").unwrap_or_default(),
        player_subteam_id,
        subteam_placement,
        team_identifier: team_identifier.clone(),
        win: bool_field(stats, "win").unwrap_or(false),
        kills: int_field(stats, "kills").unwrap_or_default(),
        deaths: int_field(stats, "deaths").unwrap_or_default(),
        assists: int_field(stats, "assists").unwrap_or_default(),
        item_ids,
        item_slots,
        role_bound_item,
        creep_score: int_field(stats, "totalMinionsKilled").unwrap_or_default()
            + int_field(stats, "neutralMinionsKilled").unwrap_or_default(),
        damage_to_champions: int_field(stats, "totalDamageDealtToChampions").unwrap_or_default(),
        gold_earned: int_field(stats, "goldEarned").unwrap_or_default(),
        vision_score: int_field(stats, "visionScore").unwrap_or_default(),
        spell_ids: ["spell1Id", "spell2Id"]
            .into_iter()
            .filter_map(|field| int_field(participant, field).or_else(|| int_field(stats, field)))
            .collect(),
        perk_ids: (0..=5)
            .filter_map(|index| int_field(&perk_stats, &format!("perk{index}")))
            .chain(["offense", "flex", "defense"].into_iter().filter_map(|key| {
                perk_stats.get("statPerks").and_then(|shards| int_field(shards, key))
            }))
            .filter(|perk_id| *perk_id > 0)
            .collect(),
        augment_ids: (1..=6)
            .filter_map(|index| player_augment_id(participant, stats, index))
            .collect(),
        primary_style_id: int_field(&perk_stats, "perkPrimaryStyle").unwrap_or_default(),
        sub_style_id: int_field(&perk_stats, "perkSubStyle").unwrap_or_default(),
        kill_participation: if team_kills > 0 {
            ((int_field(stats, "kills").unwrap_or_default()
                + int_field(stats, "assists").unwrap_or_default())
                * 100
                / team_kills)
                .clamp(0, 100)
        } else {
            0
        },
        damage_share: if team_damage > 0 {
            (int_field(stats, "totalDamageDealtToChampions").unwrap_or_default() * 100
                / team_damage)
                .clamp(0, 100)
        } else {
            0
        },
        highlight_tags,
        ally_champion_ids: champion_ids_for_team(true),
        enemy_champion_ids: champion_ids_for_team(false),
        ally_roster: roster_for_team(true),
        enemy_roster: roster_for_team(false),
        arena_teams: arena_roster_teams(participants, identities, source, is_cherry_subteam),
        duration_seconds: int_field(game, "gameDuration").unwrap_or_default(),
        started_at: int_field(game, "gameCreation").unwrap_or_default(),
    })
}

include!("match_highlight_tags.rs");

fn queue_metadata_from_value(
    value: &Value,
    maps: &[Value],
    source: &'static str,
) -> Option<QueueMetadata> {
    let queue = queue_value(value);
    let queue_id = int_field(value, "id")
        .or_else(|| int_field(value, "queueId"))
        .or_else(|| int_field(value, "gameQueueConfigId"))
        .or_else(|| queue.and_then(|item| int_field(item, "id")))?;
    let map_id = int_field(value, "mapId")
        .or_else(|| queue.and_then(|item| int_field(item, "mapId")));
    let map = map_id.and_then(|id| {
        maps.iter().find(|item| {
            int_field(item, "id").or_else(|| int_field(item, "mapId")) == Some(id)
        })
    });
    let name = non_empty_string_field(value, "name")
        .or_else(|| non_empty_string_field(value, "queueName"))
        .or_else(|| non_empty_string_field(value, "shortName"))
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "name")))
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "shortName")));
    let description = non_empty_string_field(value, "description")
        .or_else(|| non_empty_string_field(value, "queueDescription"))
        .or_else(|| non_empty_string_field(value, "detailedDescription"))
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "description")))
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "detailedDescription")));
    let short_name = non_empty_string_field(value, "shortName")
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "shortName")));
    let game_mode = non_empty_string_field(value, "gameMode")
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "gameMode")))
        .or_else(|| map.and_then(|item| non_empty_string_field(item, "gameMode")));
    let game_type = non_empty_string_field(value, "gameType")
        .or_else(|| queue.and_then(|item| non_empty_string_field(item, "gameType")));
    let game_type_config_id = match_game_type_config_id(value);
    let category = classify_queue(
        queue_id,
        map_id.unwrap_or_default(),
        game_mode.as_deref().unwrap_or_default(),
        game_type.as_deref().unwrap_or_default(),
        name.as_deref(),
        description.as_deref(),
        game_type_config_id,
    );
    Some(QueueMetadata {
        queue_id,
        name,
        description,
        short_name,
        map_id,
        game_mode,
        game_type,
        game_type_config_id,
        map_icon_uri: non_empty_string_field(value, "mapIconUri"),
        is_enabled: value.get("isEnabled").and_then(Value::as_bool),
        is_visible: value.get("isVisible").and_then(Value::as_bool),
        is_custom: value.get("isCustom").and_then(Value::as_bool),
        is_limited_time_queue: value.get("isLimitedTimeQueue").and_then(Value::as_bool),
        queue_availability: non_empty_string_field(value, "queueAvailability"),
        game_select_priority: int_field(value, "gameSelectPriority"),
        game_select_category: non_empty_string_field(value, "gameSelectCategory"),
        game_select_mode_group: non_empty_string_field(value, "gameSelectModeGroup"),
        category: Some(category),
        ranked: value.get("isRanked").and_then(Value::as_bool).or(Some(category == "ranked")),
        source,
    })
}

fn map_asset_uri(value: &Value, asset_name: &str) -> Option<String> {
    value
        .get("assets")
        .and_then(|assets| assets.get(asset_name))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|asset| !asset.is_empty())
        .map(ToOwned::to_owned)
}

fn apply_match_queue_metadata(match_item: &mut RecentMatch, value: &Value, source: &'static str) {
    let name = match_queue_name(value);
    let description = match_queue_description(value);
    let game_type_config_id = match_game_type_config_id(value);
    let had_source_data = name.is_some() || description.is_some() || game_type_config_id.is_some();
    if match_item.queue_name.is_none() {
        match_item.queue_name = name;
    }
    if match_item.queue_description.is_none() {
        match_item.queue_description = description;
    }
    if match_item.game_type_config_id.is_none() {
        match_item.game_type_config_id = game_type_config_id;
    }
    if had_source_data {
        match_item.queue_source = Some(source);
        let category = classify_queue(
            match_item.queue_id,
            match_item.map_id,
            &match_item.game_mode,
            &match_item.game_type,
            match_item.queue_name.as_deref(),
            match_item.queue_description.as_deref(),
            match_item.game_type_config_id,
        );
        match_item.queue_category = Some(category);
        match_item.queue_ranked = Some(category == "ranked");
    }
}

fn apply_sgp_recent_match_metadata(match_item: &mut RecentMatch, summary: &Value, puuid: &str) {
    let Some(participants) = sgp_participants(summary) else {
        return;
    };
    let own_participant = participants
        .iter()
        .find(|participant| non_empty_string_field(participant, "puuid").as_deref() == Some(puuid));
    if let Some(participant) = own_participant {
        let summary_stats = participant.get("stats").unwrap_or(participant);
        let summary_team_identifier = participant_team_identifier(
            participant, summary_stats, match_item.is_cherry_subteam,
        );
        let summary_team_kills = participants.iter().filter(|candidate| {
            let stats = candidate.get("stats").unwrap_or(candidate);
            participant_team_identifier(candidate, stats, match_item.is_cherry_subteam)
                == summary_team_identifier
        }).map(|candidate| {
            let stats = candidate.get("stats").unwrap_or(candidate);
            int_field(stats, "kills").unwrap_or_default()
        }).sum::<i64>();
        match_item.highlight_tags = Some(build_match_highlight_tags(
            summary, participant, &participants, &summary_team_identifier,
            summary_team_kills, match_item.is_cherry_subteam,
        ));
        let team_position = participant_team_position(participant, participant, "sgp");
        if !team_position.is_empty() {
            match_item.team_position = team_position;
        }
        match_item.player_subteam_id = participant_player_subteam_id(participant, participant);
        match_item.subteam_placement = participant_subteam_placement(participant, participant);
        match_item.team_identifier =
            participant_team_identifier(participant, participant, match_item.is_cherry_subteam);
        if let Some(role_bound_item) =
            int_field(participant, "roleBoundItem").filter(|item_id| *item_id > 0)
        {
            match_item.role_bound_item = role_bound_item;
            if !match_item
                .item_slots
                .iter()
                .any(|slot| slot.slot_index >= 7 && slot.item_id == role_bound_item)
            {
                match_item.item_slots.push(MatchItemSlot {
                    item_id: role_bound_item,
                    slot_index: 7,
                });
            }
        }
    }

    if match_item.is_cherry_subteam {
        match_item.arena_teams = arena_roster_teams(&participants, None, "sgp", true);
        let own_team_identifier = match_item.team_identifier.clone();
        match_item.ally_champion_ids = participants
            .iter()
            .filter(|participant| {
                participant_team_identifier(participant, participant, true) == own_team_identifier
            })
            .filter_map(|participant| int_field(participant, "championId"))
            .collect();
        match_item.enemy_champion_ids = participants
            .iter()
            .filter(|participant| {
                participant_team_identifier(participant, participant, true) != own_team_identifier
            })
            .filter_map(|participant| int_field(participant, "championId"))
            .collect();
        match_item.ally_roster = participants
            .iter()
            .filter(|participant| {
                participant_team_identifier(participant, participant, true) == own_team_identifier
            })
            .map(|participant| roster_player_from_participant(participant, None, "sgp", true))
            .collect();
        match_item.enemy_roster = participants
            .iter()
            .filter(|participant| {
                participant_team_identifier(participant, participant, true) != own_team_identifier
            })
            .map(|participant| roster_player_from_participant(participant, None, "sgp", true))
            .collect();
    }

    for roster_player in match_item
        .ally_roster
        .iter_mut()
        .chain(match_item.enemy_roster.iter_mut())
    {
        let Some(participant) = participants.iter().find(|participant| {
            non_empty_string_field(participant, "puuid")
                .is_some_and(|candidate| candidate == roster_player.puuid)
        }) else {
            continue;
        };
        let team_position = participant_team_position(participant, participant, "sgp");
        if !team_position.is_empty() {
            roster_player.team_position = Some(team_position);
        }
    }
}

fn queue_value(value: &Value) -> Option<&Value> {
    value.get("queue").or_else(|| {
        value
            .get("gameData")
            .and_then(|game_data| game_data.get("queue"))
    })
}

fn match_queue_name(value: &Value) -> Option<String> {
    non_empty_string_field(value, "queueName")
        .or_else(|| non_empty_string_field(value, "queueDescription"))
        .or_else(|| {
            queue_value(value).and_then(|queue| {
                non_empty_string_field(queue, "name")
                    .or_else(|| non_empty_string_field(queue, "shortName"))
                    .or_else(|| non_empty_string_field(queue, "description"))
            })
        })
}

fn match_queue_description(value: &Value) -> Option<String> {
    non_empty_string_field(value, "queueDescription")
        .or_else(|| non_empty_string_field(value, "queueDescriptionKey"))
        .or_else(|| {
            queue_value(value).and_then(|queue| {
                non_empty_string_field(queue, "description")
                    .or_else(|| non_empty_string_field(queue, "detailedDescription"))
                    .or_else(|| non_empty_string_field(queue, "name"))
            })
        })
}

fn match_game_type_config_id(value: &Value) -> Option<i64> {
    int_field(value, "gameTypeConfigId").or_else(|| {
        queue_value(value).and_then(|queue| {
            int_field(queue, "gameTypeConfigId").or_else(|| int_field(queue, "gameTypeConfig"))
        })
    })
}

fn classify_queue(
    queue_id: i64,
    map_id: i64,
    game_mode: &str,
    game_type: &str,
    queue_name: Option<&str>,
    queue_description: Option<&str>,
    game_type_config_id: Option<i64>,
) -> &'static str {
    let mode = game_mode.to_ascii_uppercase();
    let game_type = game_type.to_ascii_uppercase();
    let text = format!(
        "{} {} {} {}",
        queue_name.unwrap_or_default(),
        queue_description.unwrap_or_default(),
        game_mode,
        game_type
    )
    .to_lowercase();

    if matches!(queue_id, 420 | 440)
        || text.contains("ranked")
        || text.contains("排位")
        || text.contains("单双")
        || text.contains("灵活组排")
        || text.contains("5人排位")
    {
        return "ranked";
    }
    if queue_id == 3140 || mode == "PRACTICETOOL" || text.contains("练习") {
        return "practice";
    }
    if matches!(queue_id, 0 | 3100 | 3110 | 3120 | 3130 | 3200)
        || game_type.contains("CUSTOM")
        || game_type_config_id.is_some_and(|id| (3100..=3200).contains(&id))
        || text.contains("自定义")
        || text.contains("custom")
    {
        return "custom";
    }
    if matches!(queue_id, 830 | 840 | 850)
        || text.contains("人机")
        || text.contains("coop")
        || text.contains("intro bot")
        || text.contains("beginner bot")
        || text.contains("intermediate bot")
    {
        return "bot";
    }
    if matches!(queue_id, 1700 | 1710)
        || map_id == 30
        || mode == "CHERRY"
        || text.contains("斗魂")
        || text.contains("arena")
    {
        return "arena";
    }
    if matches!(queue_id, 450 | 2400)
        || map_id == 12
        || mode == "ARAM"
        || text.contains("大乱斗")
        || text.contains("aram")
    {
        return "aram";
    }
    if matches!(
        queue_id,
        900 | 1010 | 1020 | 1300 | 1400 | 1810 | 1820 | 1830 | 1840 | 1900
    ) || matches!(
        mode.as_str(),
        "URF" | "ARURF" | "ONEFORALL" | "ULTBOOK" | "NEXUSBLITZ" | "STRAWBERRY"
    ) || map_id == 21
        || map_id == 33
        || text.contains("无限火力")
        || text.contains("克隆")
        || text.contains("终极魔典")
        || text.contains("极限闪击")
        || text.contains("无尽狂潮")
    {
        return "entertainment";
    }
    if matches!(queue_id, 400 | 430)
        || text.contains("匹配")
        || text.contains("normal")
        || text.contains("quickplay")
        || text.contains("blind pick")
        || text.contains("draft pick")
    {
        return "normal";
    }
    "unknown"
}

fn string_field(value: &Value, field: &str) -> Option<String> {
    value.get(field)?.as_str().map(str::to_owned)
}

fn non_empty_string_field(value: &Value, field: &str) -> Option<String> {
    string_field(value, field).and_then(|text| {
        let trimmed = text.trim();
        (!trimmed.is_empty()).then(|| trimmed.to_owned())
    })
}

fn normalize_career_privacy(value: Option<&str>) -> CareerPrivacy {
    match value.map(str::trim).filter(|item| !item.is_empty()) {
        Some(item) if item.eq_ignore_ascii_case("PUBLIC") => CareerPrivacy::Public,
        Some(item) if item.eq_ignore_ascii_case("PRIVATE") => CareerPrivacy::Private,
        _ => CareerPrivacy::Unknown,
    }
}

fn valid_public_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn is_resolved_public_puuid(value: &str) -> bool {
    valid_public_identifier(value) && !value.starts_with("unknown-")
}

fn valid_display_field(value: &str, max_chars: usize) -> bool {
    !value.is_empty() && value.chars().count() <= max_chars && !value.chars().any(char::is_control)
}

fn normalized_summoner_name(summoner: &LcuSummoner) -> String {
    if summoner.game_name.is_empty() {
        summoner.display_name.clone()
    } else {
        summoner.game_name.clone()
    }
}

fn split_riot_id(value: &str) -> Option<(&str, &str)> {
    let (name, tag) = value.split_once('#')?;
    let name = name.trim();
    let tag = tag.trim();
    (!name.is_empty() && !tag.is_empty()).then_some((name, tag))
}

fn normalize_summoner_query(value: &str) -> String {
    let normalized = value.replace('＃', "#").replace('\u{3000}', " ");
    let collapsed = normalized.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.contains('#') {
        let mut parts = collapsed.splitn(2, '#');
        let name = parts.next().unwrap_or_default().trim();
        let tag = parts.next().unwrap_or_default().trim();
        return if name.is_empty() || tag.is_empty() {
            collapsed
        } else {
            format!("{name}#{tag}")
        };
    }
    let parts = collapsed.split_whitespace().collect::<Vec<_>>();
    if parts.len() >= 2 {
        let tag = parts[parts.len() - 1];
        if looks_like_riot_tag(tag) {
            return format!("{}#{}", parts[..parts.len() - 1].join(" "), tag);
        }
    }
    collapsed
}

fn looks_like_riot_tag(value: &str) -> bool {
    let count = value.chars().count();
    (2..=16).contains(&count)
        && value
            .chars()
            .all(|item| item.is_ascii_alphanumeric() || matches!(item, '_' | '-'))
}

fn query_matches_profile(
    query: &str,
    puuid: &str,
    game_name: &str,
    tag_line: Option<&str>,
) -> bool {
    let normalized = query.trim().to_lowercase();
    if normalized.is_empty() {
        return false;
    }
    if puuid.eq_ignore_ascii_case(query) {
        return true;
    }
    let name = game_name.to_lowercase();
    if name == normalized {
        return true;
    }
    if let Some(tag) = tag_line {
        let riot_id = format!("{}#{}", game_name, tag).to_lowercase();
        riot_id == normalized || riot_id.replace(' ', "") == normalized.replace(' ', "")
    } else {
        false
    }
}

fn encode_query_component(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.as_bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(char::from(*byte));
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

fn string_or_number_field(value: &Value, field: &str) -> Option<String> {
    let candidate = value.get(field)?;
    candidate
        .as_str()
        .map(str::to_owned)
        .or_else(|| candidate.as_i64().map(|number| number.to_string()))
        .or_else(|| candidate.as_u64().map(|number| number.to_string()))
}

fn int_value(value: &Value) -> Option<i64> {
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|number| i64::try_from(number).ok()))
}

fn int_field(value: &Value, field: &str) -> Option<i64> {
    int_value(value.get(field)?)
}

fn int_array_field(value: &Value, field: &str) -> Vec<i64> {
    value
        .get(field)
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(int_value)
                .filter(|item| *item > 0)
                .collect()
        })
        .unwrap_or_default()
}

fn player_augment_id(participant: &Value, stats: &Value, index: i32) -> Option<i64> {
    let keys = [
        format!("playerAugment{index}"),
        format!("PlayerAugment{index}"),
        format!("player_augment_{index}"),
        format!("augment{index}"),
    ];
    let challenges = participant.get("challenges");
    for container in [Some(participant), challenges, Some(stats)]
        .into_iter()
        .flatten()
    {
        for key in &keys {
            if let Some(id) = int_field(container, key) {
                if id > 0 {
                    return Some(id);
                }
            }
        }
    }
    None
}

fn bool_field(value: &Value, field: &str) -> Option<bool> {
    value.get(field)?.as_bool()
}

fn normalize_phase(phase: &str) -> &'static str {
    match phase {
        "None" => "ready",
        "Lobby" => "lobby",
        "Matchmaking" => "matchmaking",
        "ReadyCheck" => "ready-check",
        "ChampSelect" => "champ-select",
        "GameStart" => "game-start",
        "InProgress" | "Reconnect" => "in-game",
        "PreEndOfGame" | "WaitingForStats" => "pre-end-of-game",
        "EndOfGame" => "end-of-game",
        _ => "ready",
    }
}

async fn lcu_get<T: for<'de> Deserialize<'de>>(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
) -> Result<T, BridgeError> {
    let url = format!("{}://127.0.0.1:{}{path}", connection.protocol, connection.port);
    for attempt in 0..2 {
        let started = Instant::now();
        let response = match client
            .get(&url)
            .basic_auth("riot", Some(&connection.token))
            .send()
            .await
        {
            Ok(response) => {
                record_lcu(path, started, Some(response.status().as_u16()), response.content_length());
                response
            }
            Err(_) if attempt == 0 => {
                record_lcu(path, started, None, None);
                tokio::time::sleep(Duration::from_millis(75)).await;
                continue;
            }
            Err(_) => {
                record_lcu(path, started, None, None);
                invalidate_lcu_connection();
                return Err(BridgeError::LeagueClientRequest(
                    "local League Client connection failed".to_owned(),
                ));
            }
        };
        if response.status().is_server_error() && attempt == 0 {
            tokio::time::sleep(Duration::from_millis(75)).await;
            continue;
        }
        if matches!(response.status().as_u16(), 401 | 403) {
            invalidate_lcu_connection();
        }
        let response = response.error_for_status().map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "League Client returned HTTP {}",
                error
                    .status()
                    .map(|status| status.as_u16())
                    .unwrap_or_default()
            ))
        })?;
        return response.json::<T>().await.map_err(|_| {
            BridgeError::LeagueClientRequest(
                "League Client returned an unsupported response".to_owned(),
            )
        });
    }
    Err(BridgeError::LeagueClientRequest(
        "local League Client request failed".to_owned(),
    ))
}

async fn lcu_post_json<T: for<'de> Deserialize<'de>>(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
    body: &Value,
) -> Result<T, BridgeError> {
    let response = client
        .post(format!(
            "{}://127.0.0.1:{}{path}",
            connection.protocol, connection.port
        ))
        .basic_auth("riot", Some(&connection.token))
        .json(body)
        .send()
        .await
        .map_err(|_| {
            invalidate_lcu_connection();
            BridgeError::LeagueClientRequest("local League Client connection failed".to_owned())
        })?
        .error_for_status()
        .map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "League Client returned HTTP {}",
                error
                    .status()
                    .map(|status| status.as_u16())
                    .unwrap_or_default()
            ))
        })?;
    response.json::<T>().await.map_err(|_| {
        BridgeError::LeagueClientRequest(
            "League Client returned an unsupported response".to_owned(),
        )
    })
}
