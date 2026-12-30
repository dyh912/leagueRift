fn tournament_lcu_url(connection: &LcuConnection, path: &str) -> String {
    format!("{}://127.0.0.1:{}{path}", connection.protocol, connection.port)
}

async fn tournament_lcu_request(
    method: reqwest::Method,
    client: &Client,
    connection: &LcuConnection,
    path: &str,
    body: Option<&Value>,
) -> Result<Value, BridgeError> {
    let mut request = client
        .request(method, tournament_lcu_url(connection, path))
        .basic_auth("riot", Some(&connection.token));
    if let Some(body) = body {
        request = request.json(body);
    }
    let response = request
        .send()
        .await
        .map_err(|_| {
            BridgeError::LeagueClientRequest("local League Client connection failed".to_owned())
        })?
        .error_for_status()
        .map_err(|error| {
            BridgeError::LeagueClientRequest(format!(
                "League Client returned HTTP {}",
                error.status().map(|status| status.as_u16()).unwrap_or_default()
            ))
        })?;
    let text = response.text().await.map_err(|_| {
        BridgeError::LeagueClientRequest("League Client returned an unreadable response".to_owned())
    })?;
    if text.trim().is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str(&text).map_err(|_| {
        BridgeError::LeagueClientRequest("League Client returned an unsupported response".to_owned())
    })
}

async fn tournament_lcu_get(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
) -> Result<Value, BridgeError> {
    tournament_lcu_request(reqwest::Method::GET, client, connection, path, None).await
}

async fn tournament_lcu_post(
    client: &Client,
    connection: &LcuConnection,
    path: &str,
    body: &Value,
) -> Result<Value, BridgeError> {
    tournament_lcu_request(reqwest::Method::POST, client, connection, path, Some(body)).await
}
