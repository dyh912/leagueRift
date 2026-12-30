fn player_platform_from_value(value: &Value) -> Option<String> {
    ["platformId", "currentPlatformId"]
        .into_iter()
        .filter_map(|field| string_field(value, field))
        .find_map(|value| normalize_supported_platform_id(&value).ok())
}

fn stamp_match_roster_platform(match_item: &mut RecentMatch, request_platform: Option<&str>) {
    let Some(platform) = request_platform else {
        return;
    };
    for player in match_item
        .ally_roster
        .iter_mut()
        .chain(match_item.enemy_roster.iter_mut())
        .chain(
            match_item
                .arena_teams
                .iter_mut()
                .flat_map(|team| team.players.iter_mut()),
        )
    {
        if player.platform_id.is_none() {
            player.platform_id = Some(platform.to_owned());
        }
        if player.region.is_none() {
            player.region = Some(platform_display_name(platform));
        }
    }
}

#[cfg(test)]
mod player_platform_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn roster_preserves_explicit_target_platform() {
        let player = roster_player_from_participant(
            &json!({
                "puuid":"target", "championId":64, "platformId":"BGP2"
            }),
            None,
            "sgp",
            false,
        );
        assert_eq!(player.platform_id.as_deref(), Some("BGP2"));
        let json = serde_json::to_value(player).unwrap();
        assert_eq!(json["platformId"], "BGP2");
    }

    #[test]
    fn history_request_platform_is_retained_without_overwriting_player() {
        let raw = json!({"gameId":1, "gameMode":"CLASSIC", "participants":[
            {"puuid":"target", "championId":64, "teamId":100, "platformId":"BGP2"},
            {"puuid":"other", "championId":103, "teamId":200}
        ]});
        let mut item = normalize_match(&raw, "target").unwrap();
        stamp_match_roster_platform(&mut item, Some("HN1"));
        assert_eq!(item.ally_roster[0].platform_id.as_deref(), Some("BGP2"));
        assert_eq!(item.enemy_roster[0].platform_id.as_deref(), Some("HN1"));
    }
}
