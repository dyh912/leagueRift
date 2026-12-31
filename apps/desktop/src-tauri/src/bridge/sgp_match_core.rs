// SUMMARY 为对局元数据与战斗统计，DETAILS 为时间线帧数据。
// 即使两者都包含 participants 数组，也必须保持各自载荷相互独立。
fn is_match_summary_game(game: &Value) -> bool {
    game.get("participants")
        .and_then(Value::as_array)
        .is_some_and(|players| {
            players.iter().any(|player| {
                let stats = player.get("stats").unwrap_or(player);
                int_field(player, "championId").is_some_and(|id| id > 0)
                    && ["kills", "deaths", "assists"]
                        .iter()
                        .all(|key| int_field(stats, key).is_some())
            })
        })
}

async fn fetch_sgp_match_summary_for_platform(
    client: &Client,
    connection: &LcuConnection,
    game_id: &str,
    platform_id: Option<&str>,
) -> Result<Value, BridgeError> {
    let context = sgp_request_context_for_platform(client, connection, platform_id).await?;
    if let Some(payload) = cached_sgp_match_summary(&context.platform_id, game_id).await {
        if game_from_sgp_summary(&payload, game_id).is_some() {
            record_sgp_cache_hit("sgp.summary");
            return Ok(payload);
        }
    }
    let response = sgp_get_with_retry(
        client,
        &format!(
            "{}/match-history-query/v1/products/lol/{}_{game_id}/SUMMARY",
            context.base_url,
            context.platform_id.to_ascii_uppercase(),
        ),
        &context.access_token,
    )
    .await?;
    if matches!(
        response.status(),
        reqwest::StatusCode::UNAUTHORIZED | reqwest::StatusCode::FORBIDDEN
    ) {
        invalidate_sgp_context().await;
    }
    let response = response.error_for_status().map_err(|error| {
        BridgeError::LeagueClientRequest(format!(
            "SGP match summary returned HTTP {}",
            error
                .status()
                .map(|status| status.as_u16())
                .unwrap_or_default()
        ))
    })?;
    let payload = response.json::<Value>().await.map_err(|_| {
        BridgeError::LeagueClientRequest("SGP returned an unsupported summary".to_owned())
    })?;
    if game_from_sgp_summary(&payload, game_id).is_none() {
        return Err(BridgeError::LeagueClientRequest(
            "SGP match summary has no combat statistics".to_owned(),
        ));
    }
    let game = Arc::new(decode_sgp_json_payload(&payload));
    remember_sgp_match_summaries(&context.platform_id, &[game]).await;
    Ok(payload)
}

#[cfg(test)]
mod sgp_core_payload_tests {
    use super::*;

    #[test]
    fn timeline_participant_identities_cannot_become_a_match_core() {
        let details = serde_json::json!({"json": {
            "gameId": 123, "frameInterval": 60000, "endOfGameResult": "GameComplete",
            "participants": [{"participantId": 1, "puuid": "self"}], "frames": []
        }});
        assert!(timeline_from_sgp_payload(&details).is_ok());
        assert!(game_from_sgp_summary(&details, "123").is_none());
    }

    #[test]
    fn summary_keeps_zero_kda_and_rejects_another_game_id() {
        let summary = serde_json::json!({"json": {"gameId":123,"queueId":450,
            "participants":[{"participantId":1,"puuid":"self","championId":22,
                "kills":0,"deaths":0,"assists":0,"win":false}]}});
        let game = game_from_sgp_summary(&summary, "123").unwrap();
        assert_eq!(game["participants"][0]["championId"], 22);
        assert!(game_from_sgp_summary(&summary, "456").is_none());
    }
}
