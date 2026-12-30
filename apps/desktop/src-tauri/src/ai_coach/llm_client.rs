use super::config::AiCoachConfig;
use super::review_digest::MatchReviewDigest;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReviewMistake {
    pub time_label: String,
    pub issue: String,
    pub fix: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReviewReport {
    pub headline: String,
    pub strengths: Vec<String>,
    pub key_mistakes: Vec<AiReviewMistake>,
    pub next_game_checklist: Vec<String>,
    pub raw_markdown: String,
    pub model: String,
    pub provider_preset: String,
    pub generated_at: i64,
    pub latency_ms: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmTestResult {
    pub ok: bool,
    pub model: String,
    pub latency_ms: u64,
    pub reply_preview: String,
}

fn persona_instruction(persona: &str) -> &'static str {
    match persona {
        "strict" => {
            "你是 LPL 赛训风格的严厉主教练：指出失误直击要害、不客套、拒绝空话，但每条批评都必须给出可立刻执行的改法。"
        }
        "encouraging" => {
            "你是温和且专业的陪练教练：先肯定做得好的细节，再用鼓励的口吻指出最容易上分的 2-3 个动作。"
        }
        _ => {
            "你是职业战队数据分析师型教练：语言克制客观，严格基于提供的数据和时间点下结论，严禁编造数据。"
        }
    }
}

fn build_http_client(timeout_seconds: u64) -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(timeout_seconds.clamp(5, 60)))
        .build()
        .map_err(|error| format!("初始化 AI 请求客户端失败: {error}"))
}

fn completions_endpoint(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if trimmed.ends_with("/chat/completions") {
        trimmed.to_owned()
    } else {
        format!("{trimmed}/chat/completions")
    }
}

async fn call_chat_completion(
    config: &AiCoachConfig,
    system_prompt: &str,
    user_prompt: &str,
    max_tokens: u32,
    temperature: f32,
    timeout_override: Option<u64>,
) -> Result<(String, u64), String> {
    if !config.can_call_llm() {
        return Err(
            "尚未配置 AI 模型 API Key（如使用本地 Ollama 请将预设切换为 Ollama）".to_owned(),
        );
    }
    let endpoint = completions_endpoint(&config.base_url);
    let client = build_http_client(timeout_override.unwrap_or(config.timeout_seconds))?;
    let started = Instant::now();

    let mut request = client
        .post(&endpoint)
        .header("Content-Type", "application/json")
        .json(&json!({
            "model": config.model,
            "temperature": temperature,
            "max_tokens": max_tokens,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ]
        }));

    if !config.api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", config.api_key.trim()));
    }

    let response = request
        .send()
        .await
        .map_err(|error| format!("连接 AI 模型服务失败: {}", sanitize_reqwest_error(&error)))?;

    let status = response.status();
    let body_text = response
        .text()
        .await
        .map_err(|error| format!("读取 AI 响应失败: {}", sanitize_reqwest_error(&error)))?;

    if !status.is_success() {
        let detail = extract_error_message(&body_text);
        return Err(format!("AI 接口返回 HTTP {}：{}", status.as_u16(), detail));
    }

    let parsed: Value =
        serde_json::from_str(&body_text).map_err(|_| "AI 接口返回的不是合法 JSON".to_owned())?;
    let content = parsed
        .pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "AI 响应中缺少文本内容".to_owned())?;

    Ok((content.to_owned(), started.elapsed().as_millis() as u64))
}

fn sanitize_reqwest_error(error: &reqwest::Error) -> String {
    if error.is_timeout() {
        "请求超时".to_owned()
    } else if error.is_connect() {
        "无法连接到目标地址".to_owned()
    } else {
        "网络传输异常".to_owned()
    }
}

fn extract_error_message(body: &str) -> String {
    if let Ok(val) = serde_json::from_str::<Value>(body) {
        if let Some(msg) = val
            .pointer("/error/message")
            .and_then(Value::as_str)
            .or_else(|| val.get("message").and_then(Value::as_str))
        {
            return msg.chars().take(160).collect();
        }
    }
    body.trim().chars().take(160).collect()
}

pub fn parse_review_json_or_fallback(
    raw: &str,
    model: &str,
    provider_preset: &str,
    latency_ms: u64,
) -> AiReviewReport {
    let trimmed = raw.trim();
    let json_candidate = extract_json_block(trimmed).unwrap_or(trimmed);
    if let Ok(value) = serde_json::from_str::<Value>(json_candidate) {
        let headline = value
            .get("headline")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_owned();
        let strengths = read_string_array(value.get("strengths"));
        let next_game_checklist = read_string_array(value.get("nextGameChecklist"));
        let key_mistakes = value
            .get("keyMistakes")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .filter_map(|item| {
                        let issue = item.get("issue").and_then(Value::as_str)?.trim().to_owned();
                        if issue.is_empty() {
                            return None;
                        }
                        let time_label = item
                            .get("timeLabel")
                            .and_then(Value::as_str)
                            .unwrap_or("全局")
                            .trim()
                            .to_owned();
                        let fix = item
                            .get("fix")
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .trim()
                            .to_owned();
                        Some(AiReviewMistake {
                            time_label,
                            issue,
                            fix,
                        })
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        if !headline.is_empty() || !strengths.is_empty() || !key_mistakes.is_empty() {
            return AiReviewReport {
                headline: if headline.is_empty() {
                    "本局 AI 深度复盘".to_owned()
                } else {
                    headline
                },
                strengths,
                key_mistakes,
                next_game_checklist,
                raw_markdown: trimmed.to_owned(),
                model: model.to_owned(),
                provider_preset: provider_preset.to_owned(),
                generated_at: chrono::Utc::now().timestamp_millis(),
                latency_ms,
            };
        }
    }

    AiReviewReport {
        headline: "本局 AI 深度复盘".to_owned(),
        strengths: Vec::new(),
        key_mistakes: Vec::new(),
        next_game_checklist: Vec::new(),
        raw_markdown: trimmed.to_owned(),
        model: model.to_owned(),
        provider_preset: provider_preset.to_owned(),
        generated_at: chrono::Utc::now().timestamp_millis(),
        latency_ms,
    }
}

fn extract_json_block(raw: &str) -> Option<&str> {
    let start = raw.find('{')?;
    let end = raw.rfind('}')?;
    if end > start {
        Some(&raw[start..=end])
    } else {
        None
    }
}

fn read_string_array(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

pub async fn generate_ai_match_review(
    config: &AiCoachConfig,
    digest: &MatchReviewDigest,
) -> Result<AiReviewReport, String> {
    let system_prompt = format!(
        "{}\n你正在复盘一局《英雄联盟》真实对局。只能引用用户提供的 JSON 摘要中的真实数字和时间戳，严禁编造任何未出现的时间点或装备。\n请严格返回一个 JSON 对象（不要加多余前后缀），字段如下：\n{{\n  \"headline\": \"一句话定性本局表现（25字内）\",\n  \"strengths\": [\"亮点1\", \"亮点2\"],\n  \"keyMistakes\": [\n    {{ \"timeLabel\": \"mm:ss或阶段\", \"issue\": \"具体失误与后果\", \"fix\": \"下一局立刻可执行的改法\" }}\n  ],\n  \"nextGameChecklist\": [\"下局执行项1\", \"下局执行项2\", \"下局执行项3\"]\n}}",
        persona_instruction(&config.persona)
    );
    let compact_digest = serde_json::to_string(&json!({
        "gameMode": digest.game_mode,
        "duration": digest.duration_label,
        "timelineAvailable": digest.timeline_available,
        "focusPlayer": digest.focus_player,
        "teamKills": digest.team_kills,
        "enemyKills": digest.enemy_kills,
        "laneCheckpoints": digest.lane_checkpoints,
        "deathLedger": digest.death_ledger.iter().take(8).collect::<Vec<_>>(),
        "objectives": digest.objectives,
        "deterministicFindings": digest.improvement_points,
    }))
    .map_err(|error| format!("构造复盘上下文失败: {error}"))?;

    let user_prompt = format!("请基于以下结构化对局摘要输出中文复盘 JSON：\n{compact_digest}");
    let (raw, latency_ms) =
        call_chat_completion(config, &system_prompt, &user_prompt, 900, 0.35, None).await?;
    Ok(parse_review_json_or_fallback(
        &raw,
        &config.model,
        &config.provider_preset,
        latency_ms,
    ))
}

pub async fn generate_live_death_tip(
    config: &AiCoachConfig,
    champion_name: &str,
    game_time_label: &str,
    kills: i64,
    deaths: i64,
    assists: i64,
    cs: i64,
    current_gold: i64,
) -> Result<String, String> {
    let system_prompt = format!(
        "{}\n玩家正在局内复活倒计时。请用 1 句不超过 28 个汉字的口语化中文提醒（可直接朗读，不要 Markdown、不要编号），结合当前时间和经济给出复活后第一步动作。",
        persona_instruction(&config.persona)
    );
    let user_prompt = format!(
        "时间 {game_time_label}，英雄 {champion_name}，当前战绩 {kills}/{deaths}/{assists}，补刀 {cs}，身上金币 {current_gold}。请给一句简短语音提醒。"
    );
    let (raw, _) =
        call_chat_completion(config, &system_prompt, &user_prompt, 80, 0.4, Some(6)).await?;
    let clean: String = raw
        .replace(['\n', '\r', '*', '#', '`'], " ")
        .trim()
        .chars()
        .take(45)
        .collect();
    if clean.is_empty() {
        Err("模型返回空语音提醒".to_owned())
    } else {
        Ok(clean)
    }
}

pub async fn test_llm_connection(config: &AiCoachConfig) -> Result<LlmTestResult, String> {
    let (reply, latency_ms) = call_chat_completion(
        config,
        "你是 LeagueRift AI 教练连通性自检助手。",
        "请只回复：连接正常",
        24,
        0.0,
        Some(12),
    )
    .await?;
    Ok(LlmTestResult {
        ok: true,
        model: config.model.clone(),
        latency_ms,
        reply_preview: reply.chars().take(60).collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_fenced_json_review_report() {
        let raw = "```json\n{\"headline\":\"中期控龙出色\",\"strengths\":[\"对线稳健\"],\"keyMistakes\":[{\"timeLabel\":\"13:00\",\"issue\":\"河道被抓\",\"fix\":\"提前做眼\"}],\"nextGameChecklist\":[\"买真眼\"]}\n```";
        let report = parse_review_json_or_fallback(raw, "deepseek-chat", "deepseek", 320);
        assert_eq!(report.headline, "中期控龙出色");
        assert_eq!(report.strengths, vec!["对线稳健"]);
        assert_eq!(report.key_mistakes.len(), 1);
        assert_eq!(report.key_mistakes[0].time_label, "13:00");
        assert_eq!(report.next_game_checklist, vec!["买真眼"]);
    }
}
