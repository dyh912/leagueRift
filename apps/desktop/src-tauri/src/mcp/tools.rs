use super::config::McpServerConfig;
use crate::{
    ai_coach::{live_coach::fetch_live_game_telemetry, review_digest::extract_match_review_digest},
    bridge::{self, MatchDetailRequest, WeGameSessionState},
    encounter_history::EncounterDatabase,
};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDefinition {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
    pub annotations: Value,
}

pub fn list_tools(config: &McpServerConfig) -> Vec<McpToolDefinition> {
    let read_only = json!({
        "readOnlyHint": true,
        "destructiveHint": false,
        "idempotentHint": true,
        "openWorldHint": false
    });

    let mut tools = vec![
        McpToolDefinition {
            name: "get_client_status".to_owned(),
            description: "读取本机英雄联盟客户端运行状态、LCU 连接情况、大区与可连接进程列表（只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        },
        McpToolDefinition {
            name: "get_current_account".to_owned(),
            description: "读取当前已登录英雄联盟客户端的召唤师身份（PUUID、Riot ID、大区）及排位段位（只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        },
        McpToolDefinition {
            name: "get_current_game".to_owned(),
            description: "读取当前选人阶段或正在进行对局的双方阵容、模式与组排分组快照（只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        },
    ];

    if config.allow_sgp_history {
        tools.push(McpToolDefinition {
            name: "get_match_history".to_owned(),
            description: "通过本机 LCU/SGP 查询当前账号或指定 PUUID 的近期战绩列表（只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "properties": {
                    "puuid": { "type": "string", "description": "可选：目标玩家 PUUID；留空查询当前登录账号" },
                    "platformId": { "type": "string", "description": "可选：目标大区平台 ID（如 HN1、TJ100 等）" },
                    "begIndex": { "type": "integer", "minimum": 0, "default": 0 },
                    "pageSize": { "type": "integer", "minimum": 1, "maximum": 30, "default": 10 }
                },
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        });

        tools.push(McpToolDefinition {
            name: "get_match_detail".to_owned(),
            description: "读取指定对局 ID 的核心战绩详情（可选附带时间线，只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "required": ["gameId"],
                "properties": {
                    "gameId": { "type": "string", "description": "纯数字对局 ID" },
                    "platformId": { "type": "string", "description": "可选：大区平台 ID" },
                    "includeTimeline": { "type": "boolean", "default": false, "description": "是否附带时间线帧数据" }
                },
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        });

        tools.push(McpToolDefinition {
            name: "get_match_review_digest".to_owned(),
            description: "对指定对局执行确定性复盘特征提取，返回低 Token、带 10/14 分钟对位差与死亡账本时间戳的结构化复盘摘要（推荐给 AI 教练/Agent 直接调用）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "required": ["gameId"],
                "properties": {
                    "gameId": { "type": "string", "description": "纯数字对局 ID" },
                    "platformId": { "type": "string", "description": "可选：大区平台 ID" },
                    "focusPuuid": { "type": "string", "description": "可选：焦点玩家 PUUID；留空默认当前登录召唤师或首位玩家" }
                },
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        });

        tools.push(McpToolDefinition {
            name: "search_player".to_owned(),
            description: "按 Riot ID（如 名称#标签）或召唤师名查询玩家资料与段位（只读）。"
                .to_owned(),
            input_schema: json!({
                "type": "object",
                "required": ["query"],
                "properties": {
                    "query": { "type": "string", "description": "召唤师名称或 Riot ID" },
                    "region": { "type": "string", "description": "可选：大区名称或平台 ID" }
                },
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        });
    }

    if config.allow_live_client {
        tools.push(McpToolDefinition {
            name: "get_live_game_telemetry".to_owned(),
            description: "读取正在进行的局内对局实时数据（127.0.0.1:2999 Live Client Data API：时间、经济、KDA、补刀、复活计时、近期事件，只读）。".to_owned(),
            input_schema: json!({
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }),
            annotations: read_only.clone(),
        });
    }

    tools.push(McpToolDefinition {
        name: "list_saved_players".to_owned(),
        description: "读取 LeagueRift 本机 SQLite 中保存的玩家备注标记列表（只读）。".to_owned(),
        input_schema: json!({
            "type": "object",
            "properties": {
                "selfPuuid": { "type": "string", "description": "可选：按本人 PUUID 过滤" },
                "limit": { "type": "integer", "minimum": 1, "maximum": 200, "default": 50 }
            },
            "additionalProperties": false
        }),
        annotations: read_only,
    });

    tools
}

pub async fn execute_tool(
    app: Option<&AppHandle>,
    config: &McpServerConfig,
    name: &str,
    arguments: &Value,
) -> Result<Value, String> {
    match name {
        "get_client_status" => {
            let state = bridge::get_client_state().await;
            serde_json::to_value(state).map_err(|e| format!("序列化客户端状态失败: {e}"))
        }
        "get_current_account" => {
            let account = bridge::collect_current_account()
                .await
                .map_err(|e| e.to_string())?;
            serde_json::to_value(account).map_err(|e| format!("序列化账号资料失败: {e}"))
        }
        "get_current_game" => {
            let snapshot = bridge::get_current_game_identity_snapshot(None)
                .await
                .map_err(|e| e.to_string())?;
            serde_json::to_value(snapshot).map_err(|e| format!("序列化当前对局失败: {e}"))
        }
        "get_match_history" => {
            if !config.allow_sgp_history {
                return Err("当前 MCP 配置已禁用战绩/SGP 查询工具".to_owned());
            }
            let beg_index = arguments
                .get("begIndex")
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize;
            let page_size = arguments
                .get("pageSize")
                .and_then(Value::as_u64)
                .unwrap_or(10)
                .clamp(1, 30) as usize;
            let puuid = arguments
                .get("puuid")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let platform_id = arguments
                .get("platformId")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);

            let page = if let Some(target_puuid) = puuid {
                bridge::get_friend_match_history(
                    target_puuid.to_owned(),
                    beg_index,
                    page_size,
                    platform_id,
                )
                .await
                .map_err(|e| e.to_string())?
            } else {
                bridge::get_match_history_page(beg_index, page_size)
                    .await
                    .map_err(|e| e.to_string())?
            };
            serde_json::to_value(page).map_err(|e| format!("序列化战绩列表失败: {e}"))
        }
        "get_match_detail" => {
            if !config.allow_sgp_history {
                return Err("当前 MCP 配置已禁用战绩/SGP 查询工具".to_owned());
            }
            let game_id = required_string_arg(arguments, "gameId")?;
            let platform_id = optional_string_arg(arguments, "platformId");
            let include_timeline = arguments
                .get("includeTimeline")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let req = MatchDetailRequest {
                game_id,
                platform_id,
                puuid: None,
                expected_source: None,
                game_version: None,
            };
            if include_timeline {
                let detail = bridge::get_match_detail(req)
                    .await
                    .map_err(|e| e.to_string())?;
                serde_json::to_value(detail).map_err(|e| format!("序列化对局详情失败: {e}"))
            } else {
                let core = bridge::get_match_core_detail(req)
                    .await
                    .map_err(|e| e.to_string())?;
                serde_json::to_value(core).map_err(|e| format!("序列化对局核心数据失败: {e}"))
            }
        }
        "get_match_review_digest" => {
            if !config.allow_sgp_history {
                return Err("当前 MCP 配置已禁用战绩/SGP 查询工具".to_owned());
            }
            let game_id = required_string_arg(arguments, "gameId")?;
            let platform_id = optional_string_arg(arguments, "platformId");
            let mut focus_puuid = optional_string_arg(arguments, "focusPuuid");
            if focus_puuid.is_none() {
                if let Ok(account) = bridge::collect_current_account().await {
                    if let Ok(val) = serde_json::to_value(&account) {
                        focus_puuid = val
                            .pointer("/account/puuid")
                            .and_then(Value::as_str)
                            .map(str::to_owned);
                    }
                }
            }
            let req = MatchDetailRequest {
                game_id: game_id.clone(),
                platform_id,
                puuid: focus_puuid.clone(),
                expected_source: None,
                game_version: None,
            };
            let core = bridge::get_match_core_detail(req.clone())
                .await
                .map_err(|e| e.to_string())?;
            let core_json =
                serde_json::to_value(&core).map_err(|e| format!("序列化对局核心数据失败: {e}"))?;
            let game_value = core_json
                .get("game")
                .ok_or_else(|| "对局核心数据缺少 game 字段".to_owned())?;
            let timeline_value = match bridge::get_match_timeline(req).await {
                Ok(t) => serde_json::to_value(&t)
                    .ok()
                    .and_then(|v| v.get("timeline").cloned()),
                Err(_) => None,
            };
            let digest = extract_match_review_digest(
                &game_id,
                game_value,
                timeline_value.as_ref(),
                focus_puuid.as_deref(),
                None,
            )?;
            serde_json::to_value(digest).map_err(|e| format!("序列化复盘摘要失败: {e}"))
        }
        "search_player" => {
            if !config.allow_sgp_history {
                return Err("当前 MCP 配置已禁用战绩/SGP 查询工具".to_owned());
            }
            let query = required_string_arg(arguments, "query")?;
            let region = optional_string_arg(arguments, "region");
            let app = app.ok_or_else(|| "桌面运行时上下文不可用".to_owned())?;
            let state = app.state::<WeGameSessionState>();
            let profile = bridge::search_player_profile(state, query, region)
                .await
                .map_err(|e| e.to_string())?;
            serde_json::to_value(profile).map_err(|e| format!("序列化玩家搜索结果失败: {e}"))
        }
        "get_live_game_telemetry" => {
            if !config.allow_live_client {
                return Err("当前 MCP 配置已禁用局内 Live Client 遥测工具".to_owned());
            }
            let telemetry = fetch_live_game_telemetry().await?;
            serde_json::to_value(telemetry).map_err(|e| format!("序列化局内遥测失败: {e}"))
        }
        "list_saved_players" => {
            let app = app.ok_or_else(|| "桌面运行时上下文不可用".to_owned())?;
            let db = app.state::<EncounterDatabase>();
            let self_puuid = optional_string_arg(arguments, "selfPuuid");
            let limit = arguments
                .get("limit")
                .and_then(Value::as_i64)
                .unwrap_or(50)
                .clamp(1, 200);
            let rows = db.list_saved_players(self_puuid.as_deref(), None, limit)?;
            serde_json::to_value(rows).map_err(|e| format!("序列化玩家标记列表失败: {e}"))
        }
        _ => Err(format!("未找到 MCP 工具: {name}")),
    }
}

fn required_string_arg(arguments: &Value, key: &str) -> Result<String, String> {
    arguments
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| format!("缺少必填参数: {key}"))
}

fn optional_string_arg(arguments: &Value, key: &str) -> Option<String> {
    arguments
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}
