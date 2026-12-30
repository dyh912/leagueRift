use super::config::McpServerConfig;
use super::tools::{execute_tool, list_tools};
use serde_json::{Value, json};
use tauri::AppHandle;

pub const MCP_PROTOCOL_VERSION: &str = "2025-03-26";

#[derive(Clone, Debug)]
pub struct McpProtocolResponse {
    pub status_code: u16,
    pub body: Option<Value>,
}

fn json_rpc_result(id: Value, result: Value) -> McpProtocolResponse {
    McpProtocolResponse {
        status_code: 200,
        body: Some(json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": result
        })),
    }
}

fn json_rpc_error(id: Value, code: i64, message: impl Into<String>) -> McpProtocolResponse {
    McpProtocolResponse {
        status_code: 200,
        body: Some(json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": {
                "code": code,
                "message": message.into()
            }
        })),
    }
}

pub async fn handle_json_rpc_request(
    app: Option<&AppHandle>,
    config: &McpServerConfig,
    raw_body: &str,
) -> McpProtocolResponse {
    let parsed: Value = match serde_json::from_str(raw_body) {
        Ok(val) => val,
        Err(_) => {
            return json_rpc_error(Value::Null, -32700, "Parse error: invalid JSON");
        }
    };

    let Some(obj) = parsed.as_object() else {
        return json_rpc_error(Value::Null, -32600, "Invalid Request: expected JSON object");
    };

    let id = obj.get("id").cloned();
    let Some(method) = obj.get("method").and_then(Value::as_str) else {
        return json_rpc_error(
            id.unwrap_or(Value::Null),
            -32600,
            "Invalid Request: missing method",
        );
    };
    let params = obj.get("params").cloned().unwrap_or_else(|| json!({}));

    // 根据 MCP Streamable HTTP 规范，通知消息（无 id）返回 202 Accepted
    if id.is_none() {
        return McpProtocolResponse {
            status_code: 202,
            body: None,
        };
    }
    let request_id = id.unwrap_or(Value::Null);

    match method {
        "initialize" => json_rpc_result(
            request_id,
            json!({
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {
                    "tools": {
                        "listChanged": false
                    }
                },
                "serverInfo": {
                    "name": "leaguerift-local-mcp",
                    "version": env!("CARGO_PKG_VERSION")
                },
                "instructions": "LeagueRift local read-only MCP bridge for League of Legends LCU, SGP, Live Client telemetry, and deterministic match review digests."
            }),
        ),
        "ping" => json_rpc_result(request_id, json!({})),
        "tools/list" => {
            let tools = list_tools(config);
            json_rpc_result(request_id, json!({ "tools": tools }))
        }
        "tools/call" => {
            let Some(name) = params.get("name").and_then(Value::as_str) else {
                return json_rpc_error(request_id, -32602, "Invalid params: missing tool name");
            };
            let arguments = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));

            match execute_tool(app, config, name, &arguments).await {
                Ok(result) => {
                    let pretty = serde_json::to_string_pretty(&result)
                        .unwrap_or_else(|_| result.to_string());
                    json_rpc_result(
                        request_id,
                        json!({
                            "content": [
                                {
                                    "type": "text",
                                    "text": pretty
                                }
                            ],
                            "structuredContent": result,
                            "isError": false
                        }),
                    )
                }
                Err(error_message) => json_rpc_result(
                    request_id,
                    json!({
                        "content": [
                            {
                                "type": "text",
                                "text": error_message
                            }
                        ],
                        "isError": true
                    }),
                ),
            }
        }
        _ => json_rpc_error(request_id, -32601, format!("Method not found: {method}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn handles_initialize_ping_list_and_notification() {
        let cfg = McpServerConfig::default();

        let init = handle_json_rpc_request(
            None,
            &cfg,
            r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}"#,
        )
        .await;
        assert_eq!(init.status_code, 200);
        let body = init.body.unwrap();
        assert_eq!(body["result"]["protocolVersion"], MCP_PROTOCOL_VERSION);
        assert_eq!(body["result"]["serverInfo"]["name"], "leaguerift-local-mcp");

        let notif = handle_json_rpc_request(
            None,
            &cfg,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
        )
        .await;
        assert_eq!(notif.status_code, 202);
        assert!(notif.body.is_none());

        let list = handle_json_rpc_request(
            None,
            &cfg,
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#,
        )
        .await;
        let tools = list.body.unwrap()["result"]["tools"]
            .as_array()
            .unwrap()
            .len();
        assert_eq!(tools, 9);

        let unknown = handle_json_rpc_request(
            None,
            &cfg,
            r#"{"jsonrpc":"2.0","id":3,"method":"resources/list"}"#,
        )
        .await;
        assert_eq!(unknown.body.unwrap()["error"]["code"], -32601);
    }
}
