use super::config::{McpServerConfig, constant_time_token_eq, is_allowed_origin};
use super::protocol::handle_json_rpc_request;
use super::tools::list_tools;
use serde_json::json;
use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};
use tauri::AppHandle;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
    sync::watch,
};

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 512 * 1024;

pub struct RunningMcpServer {
    pub bound_port: u16,
    shutdown_tx: watch::Sender<bool>,
}

impl RunningMcpServer {
    pub fn shutdown(self) {
        let _ = self.shutdown_tx.send(true);
    }
}

pub type SharedConfigReader = Arc<Mutex<McpServerConfig>>;
pub type OnRequestCallback = Arc<dyn Fn(&str, bool) + Send + Sync>;

pub async fn spawn_mcp_http_server(
    port: u16,
    app: Option<AppHandle>,
    config_reader: SharedConfigReader,
    on_request: Option<OnRequestCallback>,
) -> Result<RunningMcpServer, String> {
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|error| format!("绑定 127.0.0.1:{port} 失败（端口可能被占用）: {error}"))?;
    let bound_port = listener
        .local_addr()
        .map(|addr| addr.port())
        .unwrap_or(port);
    let (shutdown_tx, mut shutdown_rx) = watch::channel(false);

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx.changed() => {
                    if *shutdown_rx.borrow() {
                        break;
                    }
                }
                accepted = listener.accept() => {
                    let Ok((stream, _peer)) = accepted else {
                        break;
                    };
                    let app_clone = app.clone();
                    let cfg_clone = Arc::clone(&config_reader);
                    let cb_clone = on_request.clone();
                    tokio::spawn(async move {
                        let _ = handle_connection(stream, app_clone, cfg_clone, cb_clone).await;
                    });
                }
            }
        }
    });

    Ok(RunningMcpServer {
        bound_port,
        shutdown_tx,
    })
}

struct ParsedHttpRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: String,
}

async fn read_http_request(
    stream: &mut TcpStream,
) -> Result<ParsedHttpRequest, (u16, &'static str)> {
    let mut buffer = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];
    let header_end;

    loop {
        let n = stream
            .read(&mut chunk)
            .await
            .map_err(|_| (400, "Failed to read request"))?;
        if n == 0 {
            return Err((400, "Empty request"));
        }
        buffer.extend_from_slice(&chunk[..n]);
        if let Some(pos) = find_header_end(&buffer) {
            header_end = pos;
            break;
        }
        if buffer.len() > MAX_HEADER_BYTES {
            return Err((431, "Request headers too large"));
        }
    }

    let header_str = std::str::from_utf8(&buffer[..header_end])
        .map_err(|_| (400, "Invalid UTF-8 in HTTP headers"))?;
    let mut lines = header_str.split("\r\n");
    let request_line = lines.next().ok_or((400, "Missing request line"))?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().ok_or((400, "Missing method"))?.to_owned();
    let raw_target = parts.next().ok_or((400, "Missing path"))?;
    let path = raw_target
        .split('?')
        .next()
        .unwrap_or(raw_target)
        .to_owned();

    let mut headers = HashMap::new();
    for line in lines {
        if let Some((name, val)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), val.trim().to_owned());
        }
    }

    let content_length = headers
        .get("content-length")
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > MAX_BODY_BYTES {
        return Err((413, "Request payload too large"));
    }

    let body_start = header_end + 4;
    while buffer.len() < body_start + content_length {
        let n = stream
            .read(&mut chunk)
            .await
            .map_err(|_| (400, "Failed reading request body"))?;
        if n == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..n]);
        if buffer.len() > body_start + MAX_BODY_BYTES {
            return Err((413, "Request payload too large"));
        }
    }

    let end = (body_start + content_length).min(buffer.len());
    let body = String::from_utf8_lossy(&buffer[body_start..end]).to_string();

    Ok(ParsedHttpRequest {
        method,
        path,
        headers,
        body,
    })
}

fn find_header_end(bytes: &[u8]) -> Option<usize> {
    bytes.windows(4).position(|w| w == b"\r\n\r\n")
}

async fn write_http_response(
    stream: &mut TcpStream,
    status: u16,
    origin: Option<&str>,
    body: Option<&str>,
) -> std::io::Result<()> {
    let reason = match status {
        200 => "OK",
        202 => "Accepted",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        _ => "Internal Server Error",
    };
    let payload = body.unwrap_or("");
    let cors_origin = origin.filter(|o| is_allowed_origin(Some(*o)));
    let mut response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n",
        payload.len()
    );
    if let Some(allowed) = cors_origin {
        response.push_str(&format!(
            "Access-Control-Allow-Origin: {allowed}\r\nAccess-Control-Allow-Headers: Content-Type, Authorization, Mcp-Session-Id\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nVary: Origin\r\n"
        ));
    }
    response.push_str("\r\n");
    response.push_str(payload);
    stream.write_all(response.as_bytes()).await?;
    stream.flush().await
}

async fn handle_connection(
    mut stream: TcpStream,
    app: Option<AppHandle>,
    config_reader: SharedConfigReader,
    on_request: Option<OnRequestCallback>,
) -> std::io::Result<()> {
    let req = match read_http_request(&mut stream).await {
        Ok(req) => req,
        Err((status, msg)) => {
            let body = json!({ "error": msg }).to_string();
            return write_http_response(&mut stream, status, None, Some(&body)).await;
        }
    };

    let origin = req.headers.get("origin").map(String::as_str);
    if !is_allowed_origin(origin) {
        let body = json!({ "error": "Forbidden Origin" }).to_string();
        return write_http_response(&mut stream, 403, None, Some(&body)).await;
    }

    if req.method == "OPTIONS" {
        return write_http_response(&mut stream, 204, origin, None).await;
    }

    let config = match config_reader.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => McpServerConfig::default(),
    };

    if req.method == "GET" && req.path == "/health" {
        let body = json!({
            "status": "ok",
            "server": "leaguerift-local-mcp",
            "version": env!("CARGO_PKG_VERSION"),
            "toolsCount": list_tools(&config).len(),
            "requireAuth": config.require_auth
        })
        .to_string();
        return write_http_response(&mut stream, 200, origin, Some(&body)).await;
    }

    if req.path != "/mcp" {
        let body = json!({ "error": "Not Found" }).to_string();
        return write_http_response(&mut stream, 404, origin, Some(&body)).await;
    }

    if req.method != "POST" {
        let body = json!({ "error": "Method Not Allowed: use POST /mcp" }).to_string();
        return write_http_response(&mut stream, 405, origin, Some(&body)).await;
    }

    if config.require_auth {
        let authorized = req
            .headers
            .get("authorization")
            .and_then(|v| {
                v.strip_prefix("Bearer ")
                    .or_else(|| v.strip_prefix("bearer "))
            })
            .is_some_and(|token| constant_time_token_eq(&config.auth_token, token.trim()));
        if !authorized {
            if let Some(cb) = &on_request {
                cb("unauthorized", false);
            }
            let body = json!({ "error": "Unauthorized: invalid Bearer token" }).to_string();
            return write_http_response(&mut stream, 401, origin, Some(&body)).await;
        }
    }

    let method_label = serde_json::from_str::<serde_json::Value>(&req.body)
        .ok()
        .and_then(|v| {
            let m = v.get("method")?.as_str()?.to_owned();
            if m == "tools/call" {
                let tool = v
                    .pointer("/params/name")
                    .and_then(|n| n.as_str())
                    .unwrap_or("unknown");
                Some(format!("tools/call:{tool}"))
            } else {
                Some(m)
            }
        })
        .unwrap_or_else(|| "invalid-json".to_owned());

    let response = handle_json_rpc_request(app.as_ref(), &config, &req.body).await;
    if let Some(cb) = &on_request {
        cb(&method_label, response.status_code < 400);
    }

    let body_text = response.body.map(|v| v.to_string());
    write_http_response(
        &mut stream,
        response.status_code,
        origin,
        body_text.as_deref(),
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn binds_loopback_enforces_auth_origin_and_serves_mcp() {
        let cfg = McpServerConfig {
            enabled: true,
            port: 0,
            require_auth: true,
            auth_token: "test-secret-token-1234567890".to_owned(),
            allow_live_client: true,
            allow_sgp_history: true,
        };
        let reader = Arc::new(Mutex::new(cfg.clone()));
        let server = spawn_mcp_http_server(0, None, reader, None).await.unwrap();
        let port = server.bound_port;
        let client = reqwest::Client::builder().no_proxy().build().unwrap();

        // 健康检查无需鉴权即可成功
        let health = client
            .get(format!("http://127.0.0.1:{port}/health"))
            .send()
            .await
            .unwrap();
        assert_eq!(health.status().as_u16(), 200);

        // 缺少鉴权信息时返回 401 拒绝
        let unauth = client
            .post(format!("http://127.0.0.1:{port}/mcp"))
            .body(r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(unauth.status().as_u16(), 401);

        // 非法 Origin 来源返回 403 拒绝
        let evil = client
            .post(format!("http://127.0.0.1:{port}/mcp"))
            .header("Origin", "https://attacker.example")
            .header("Authorization", format!("Bearer {}", cfg.auth_token))
            .body(r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(evil.status().as_u16(), 403);

        // 合法的 initialize 请求应成功
        let ok = client
            .post(format!("http://127.0.0.1:{port}/mcp"))
            .header("Authorization", format!("Bearer {}", cfg.auth_token))
            .body(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(ok.status().as_u16(), 200);
        let payload: serde_json::Value = ok.json().await.unwrap();
        assert_eq!(
            payload["result"]["serverInfo"]["name"],
            "leaguerift-local-mcp"
        );

        server.shutdown();
    }
}
