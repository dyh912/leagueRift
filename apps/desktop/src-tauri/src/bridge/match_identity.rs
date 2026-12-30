// SGP 的 Riot ID 字段属于公开玩家身份信息，与对局战斗统计相分离。
fn compatible_match_identity<'a>(identity: Option<&'a Value>, puuid: Option<&str>) -> Option<&'a Value> {
    identity.filter(|value| match (puuid, non_empty_string_field(value, "puuid")) {
        (Some(expected), Some(actual)) => expected == actual,
        _ => true,
    })
}

fn match_player_identity(participant: &Value, supplied: Option<&Value>) -> Value {
    let nested = participant.get("identity");
    let puuid = non_empty_string_field(participant, "puuid")
        .or_else(|| nested.and_then(|p| non_empty_string_field(p, "puuid")))
        .or_else(|| supplied.and_then(|p| non_empty_string_field(p, "puuid")));
    let nested = compatible_match_identity(nested, puuid.as_deref());
    let supplied = compatible_match_identity(supplied, puuid.as_deref());
    let mut identity = nested.and_then(Value::as_object).cloned().unwrap_or_default();
    if let Some(fields) = supplied.and_then(Value::as_object) { identity.extend(fields.clone()); }
    let identity_value = Value::Object(identity.clone());
    let name = non_empty_string_field(participant, "riotIdGameName")
        .or_else(|| non_empty_string_field(&identity_value, "riotIdGameName"))
        .or_else(|| non_empty_string_field(&identity_value, "gameName"))
        .or_else(|| non_empty_string_field(participant, "gameName"))
        .or_else(|| non_empty_string_field(&identity_value, "summonerName"))
        .or_else(|| non_empty_string_field(participant, "summonerName"));
    let tag = non_empty_string_field(participant, "riotIdTagline")
        .or_else(|| non_empty_string_field(participant, "riotIdTagLine"))
        .or_else(|| non_empty_string_field(&identity_value, "tagLine"))
        .or_else(|| non_empty_string_field(&identity_value, "riotIdTagline"))
        .or_else(|| non_empty_string_field(participant, "tagLine"));
    for (key, value) in [("puuid", puuid), ("gameName", name), ("tagLine", tag)] {
        if let Some(value) = value { identity.insert(key.to_owned(), Value::String(value)); }
    }
    Value::Object(identity)
}

fn normalize_match_player_identities(game: &mut Value, sgp_summary: Option<&Value>) {
    let existing = game.get("participantIdentities").and_then(Value::as_array).cloned().unwrap_or_default();
    let sgp = sgp_summary.and_then(sgp_participants);
    let Some(participants) = game.get_mut("participants").and_then(Value::as_array_mut) else { return; };
    let mut identities = Vec::new();
    for participant in participants {
        let id = int_field(participant, "participantId");
        let supplied = existing.iter().find(|entry| id.is_some() && int_field(entry, "participantId") == id).and_then(|entry| entry.get("player"));
        let mut identity = match_player_identity(participant, supplied);
        let puuid = non_empty_string_field(&identity, "puuid");
        let patch = sgp.as_ref().and_then(|players| players.iter().find(|candidate| {
            match puuid.as_deref() {
                Some(expected) => non_empty_string_field(candidate, "puuid").as_deref() == Some(expected),
                None => id.is_some() && int_field(candidate, "participantId") == id,
            }
        }));
        if let Some(patch) = patch { identity = match_player_identity(patch, Some(&identity)); }
        if let Some(fields) = participant.as_object_mut() { fields.insert("identity".to_owned(), identity.clone()); }
        if let Some(id) = id { identities.push(serde_json::json!({"participantId":id,"player":identity})); }
    }
    if let Some(fields) = game.as_object_mut() { fields.insert("participantIdentities".to_owned(), Value::Array(identities)); }
}

#[cfg(test)]
mod match_identity_tests {
    use super::*;
    #[tokio::test]
    #[ignore = "Read-only probe for an explicitly supplied real match and connected League Client"]
    async fn real_match_identity_read_probe() {
        let game_id = std::env::var("LEAGUERIFT_IDENTITY_PROBE_GAME_ID").expect("explicit game ID required");
        let detail = get_match_core_detail(MatchDetailRequest { game_id, platform_id: None, puuid: None, expected_source: Some("sgp".to_owned()), game_version: None }).await.expect("read-only core request");
        let players = detail.game.get("participantIdentities").and_then(Value::as_array).expect("identities");
        let named = players.iter().filter(|entry| entry.get("player").and_then(|p| non_empty_string_field(p, "gameName")).is_some()).count();
        let tagged = players.iter().filter(|entry| entry.get("player").and_then(|p| non_empty_string_field(p, "tagLine")).is_some()).count();
        println!("{}", serde_json::json!({"gameId":detail.game_id,"source":detail.game_source,"players":players.len(),"namedPlayers":named,"taggedPlayers":tagged,"readOnly":true}));
        assert_eq!(named, players.len());
        assert_eq!(tagged, players.len());
        assert_eq!(players.len(), 10);
    }
    #[test]
    fn riot_id_is_normalized_for_every_participant_without_changing_stats() {
        let mut game = serde_json::json!({"participants":[
            {"participantId":1,"puuid":"blue","riotIdGameName":"真实蓝方","riotIdTagline":"HN1","championId":22,"kills":7},
            {"participantId":6,"puuid":"red","riotIdGameName":"真实红方","riotIdTagline":"HN2","championId":103,"kills":6}
        ]});
        normalize_match_player_identities(&mut game, None);
        assert_eq!(game["participantIdentities"][0]["player"]["gameName"], "真实蓝方");
        assert_eq!(game["participantIdentities"][1]["player"]["tagLine"], "HN2");
        assert_eq!(game["participants"][0]["kills"], 7);
    }
    #[test]
    fn sgp_repairs_lcu_identity_by_puuid_even_if_participant_ids_differ() {
        let mut game = serde_json::json!({"participants":[{"participantId":1,"championId":22}],"participantIdentities":[{"participantId":1,"player":{"puuid":"self"}}]});
        let summary = serde_json::json!({"json":{"participants":[
            {"participantId":1,"puuid":"someone-else","riotIdGameName":"错误玩家"},
            {"participantId":7,"puuid":"self","riotIdGameName":"正确玩家","riotIdTagline":"123"}
        ]}});
        normalize_match_player_identities(&mut game, Some(&summary));
        assert_eq!(game["participants"][0]["identity"]["gameName"], "正确玩家");
        assert_eq!(game["participantIdentities"][0]["player"]["puuid"], "self");
    }
    #[test]
    fn conflicting_identity_does_not_supply_another_players_name() {
        let mut game = serde_json::json!({"participants":[{"participantId":1,"puuid":"self"}],"participantIdentities":[{"participantId":1,"player":{"puuid":"other","gameName":"错误玩家"}}]});
        normalize_match_player_identities(&mut game, None);
        assert!(game["participants"][0]["identity"].get("gameName").is_none());
        assert_eq!(game["participants"][0]["identity"]["puuid"], "self");
    }
}
