pub async fn start_lcu_event_bridge(app: AppHandle) {
    let mut last_connection = String::new();
    loop {
        let Some(connection) = find_lcu_connection() else {
            if !last_connection.is_empty() {
                invalidate_sgp_context().await;
                let _ = app.emit(
                    "lcu://connection",
                    serde_json::json!({
                        "status": "disconnected",
                    }),
                );
                last_connection.clear();
            }
            tokio::time::sleep(Duration::from_secs(5)).await;
            continue;
        };
        let identity = connection_identity(&connection);
        if identity != last_connection {
            invalidate_sgp_context().await;
            last_connection = identity;
            let _ = app.emit(
                "lcu://connection",
                serde_json::json!({
                    "status": "connected",
                    "region": connection.region,
                    "platformId": current_connection_platform(&connection),
                }),
            );
        }
        if run_lcu_event_session(&app, &connection).await.is_err() {
            let _ = app.emit(
                "lcu://connection",
                serde_json::json!({
                    "status": "reconnecting",
                }),
            );
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
    }
}

fn lcu_event_request(
    connection: &LcuConnection,
) -> Result<tokio_tungstenite::tungstenite::handshake::client::Request, BridgeError> {
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;
    let url = format!("wss://127.0.0.1:{}", connection.port);
    let authorization = format!(
        "Basic {}",
        base64::engine::general_purpose::STANDARD.encode(format!("riot:{}", connection.token))
    );
    // 手动构造 HTTP Request 会绕过 tungstenite 必需的协议升级请求头；
    // 先基于 URL 生成标准升级请求头，再附加本地鉴权信息。
    let mut request = url
        .into_client_request()
        .map_err(|error| BridgeError::LeagueClientRequest(error.to_string()))?;
    request.headers_mut().insert(
        "Authorization",
        authorization.parse().map_err(|_| {
            BridgeError::LeagueClientRequest("Invalid local authorization header".into())
        })?,
    );
    Ok(request)
}

fn lcu_event_subscriptions() -> Vec<Value> {
    vec![serde_json::json!([5, "OnJsonApiEvent"])]
}

async fn run_lcu_event_session(
    app: &AppHandle,
    connection: &LcuConnection,
) -> Result<(), BridgeError> {
    let request = lcu_event_request(connection)?;
    let tls_connector = native_tls::TlsConnector::builder()
        .danger_accept_invalid_certs(true)
        .build()
        .map_err(|error| BridgeError::LeagueClientRequest(error.to_string()))?;
    let (mut socket, _) = tokio::time::timeout(
        Duration::from_secs(10),
        tokio_tungstenite::connect_async_tls_with_config(
            request,
            None,
            false,
            Some(tokio_tungstenite::Connector::NativeTls(tls_connector)),
        ),
    )
    .await
    .map_err(|_| BridgeError::LeagueClientRequest("LCU websocket handshake timed out".into()))?
    .map_err(|error| BridgeError::LeagueClientRequest(error.to_string()))?;
    for subscription in lcu_event_subscriptions() {
        socket
            .send(tokio_tungstenite::tungstenite::Message::Text(
                subscription.to_string().into(),
            ))
            .await
            .map_err(|error| BridgeError::LeagueClientRequest(error.to_string()))?;
    }
    while let Some(message) = socket.next().await {
        let message =
            message.map_err(|error| BridgeError::LeagueClientRequest(error.to_string()))?;
        let tokio_tungstenite::tungstenite::Message::Text(text) = message else {
            continue;
        };
        let Ok(Value::Array(payload)) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let Some(Value::Object(event)) = payload.get(2) else {
            continue;
        };
        let Some(uri) = event.get("uri").and_then(Value::as_str) else {
            continue;
        };
        let data = event.get("data").cloned().unwrap_or(Value::Null);
        if uri == "/lol-chat/v1/friends" || uri.starts_with("/lol-chat/v1/friends/") {
            let _ = app.emit("lcu://friends-changed", ());
            continue;
        }
        if matches!(
            uri,
            "/lol-gameflow/v1/gameflow-phase"
                | "/lol-gameflow/v1/session"
                | "/lol-champ-select/v1/session"
                | "/lol-matchmaking/v1/ready-check"
        ) {
            crate::automation::dispatch_lcu_event(app, uri, &data);
        }
        if uri == "/lol-gameflow/v1/gameflow-phase" {
            let phase = data.as_str().unwrap_or("");
            crate::ai_coach::dispatch_gameflow_phase(app, phase);
        }
        let event_name = match uri {
            "/lol-gameflow/v1/gameflow-phase" => "lcu://gameflow-phase",
            "/lol-gameflow/v1/session" => "lcu://gameflow-session",
            "/lol-champ-select/v1/session" => "lcu://champ-select",
            "/lol-lobby/v2/lobby" => "lcu://lobby",
            _ => continue,
        };
        let _ = app.emit(event_name, data);
    }
    Err(BridgeError::LeagueClientRequest(
        "LCU websocket closed".to_owned(),
    ))
}

#[cfg(test)]
mod lcu_event_transport_tests {
    use super::*;

    #[test]
    fn websocket_handshake_contains_library_generated_upgrade_headers() {
        let connection = LcuConnection {
            protocol: "https".into(),
            port: 12345,
            token: "synthetic-only".into(),
            region: None,
            rso_platform_id: None,
        };
        let request = lcu_event_request(&connection).unwrap();
        assert!(request.headers().contains_key("Authorization"));
        assert!(
            tokio_tungstenite::tungstenite::handshake::client::generate_request(request).is_ok(),
            "Handshake request must be wire-valid"
        );
    }

    #[test]
    fn wamp_subscribes_once_without_unsupported_uri_argument() {
        assert_eq!(
            lcu_event_subscriptions(),
            vec![serde_json::json!([5, "OnJsonApiEvent"])]
        );
    }
}
