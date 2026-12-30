async fn fetch_timeline_with_fallback<S, L, F>(
    game_id: &str,
    sgp: S,
    lcu: F,
) -> Result<(&'static str, Value), BridgeError>
where
    S: std::future::Future<Output = Result<Value, BridgeError>>,
    L: std::future::Future<Output = Result<Value, BridgeError>>,
    F: FnOnce() -> L,
{
    let started = std::time::Instant::now();
    let sgp_error = match sgp.await {
        Ok(timeline) => {
            eprintln!("[timeline] gameId={game_id} sgp=success lcu=skipped source=sgp frames={} cost={}ms",
                timeline["frames"].as_array().map_or(0, Vec::len), started.elapsed().as_millis());
            return Ok(("sgp", timeline));
        }
        Err(error) => timeline_error_type(&error),
    };
    match lcu().await {
        Ok(timeline) => {
            eprintln!("[timeline] gameId={game_id} sgp=failure lcu=success source=lcu frames={} cost={}ms",
                timeline["frames"].as_array().map_or(0, Vec::len), started.elapsed().as_millis());
            Ok(("lcu", timeline))
        }
        Err(error) => {
            let lcu_error = timeline_error_type(&error);
            eprintln!("[timeline] gameId={game_id} sgp=failure lcu=failure source=unavailable frames=0 cost={}ms", started.elapsed().as_millis());
            // 仅保留错误分类，绝不记录请求错误详情或凭据信息。
            Err(BridgeError::LeagueClientRequest(format!("Timeline unavailable: gameId={game_id}, SGP={sgp_error}, LCU={lcu_error}")))
        }
    }
}

fn timeline_error_type(error: &BridgeError) -> &'static str {
    match error {
        BridgeError::LeagueClientUnavailable => "client-unavailable",
        BridgeError::LeagueClientRequest(_) => "request-or-payload-failed",
        _ => "bridge-failed",
    }
}

#[cfg(test)]
mod timeline_loading_tests {
    use super::*;

    #[test]
    fn details_decodes_object_string_and_root_frames() {
        let raw = serde_json::json!({"frames":[{"timestamp":60000}], "participants":[{"participantId":1,"teamPosition":"JUNGLE","spell1Id":11}]});
        for payload in [serde_json::json!({"json":raw.clone()}), serde_json::json!({"json":raw.to_string()}), raw.clone()] {
            assert_eq!(timeline_from_sgp_payload(&payload).unwrap()["frames"], raw["frames"]);
            assert_eq!(sgp_participants(&payload).unwrap()[0]["teamPosition"], "JUNGLE");
            let mut game = serde_json::json!({"participants":[{"participantId":1}]});
            apply_sgp_participant_fields_to_game(&mut game, &payload);
            assert_eq!(game["participants"][0]["teamPosition"], "JUNGLE");
        }
    }

    #[tokio::test]
    async fn sgp_success_skips_lcu() {
        let result = fetch_timeline_with_fallback("1", async { Ok(serde_json::json!({"frames":[{}]})) }, || async { panic!("LCU must not run") }).await.unwrap();
        assert_eq!(result.0, "sgp");
    }

    #[tokio::test]
    async fn sgp_failure_uses_lcu_and_double_failure_is_error() {
        let result = fetch_timeline_with_fallback("1", async { Err(BridgeError::LeagueClientUnavailable) }, || async { Ok(serde_json::json!({"frames":[{}]})) }).await.unwrap();
        assert_eq!(result.0, "lcu");
        let result = fetch_timeline_with_fallback("2", async { Err(BridgeError::LeagueClientRequest("secret must not escape".into())) }, || async { Err(BridgeError::LeagueClientUnavailable) }).await;
        let error = result.unwrap_err().to_string();
        assert!(error.contains("gameId=2"));
        assert!(!error.contains("secret"));
        assert!(timeline_from_sgp_payload(&serde_json::json!({"json":"bad"})).is_err());
    }
}
