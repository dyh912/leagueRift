use super::super::{WeGameSessionState, apply_wegame_common_headers, apply_wegame_session_headers};
use super::types::*;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::time::Duration;

const WEGAME_EXP_RANK_URL: &str =
    "https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/GetExpRank";

#[derive(Serialize)]
struct WeGameExpRankRequest {
    rank_type: &'static str,
    set: i64,
    area: i64,
    champion_id: i64,
    offset: i64,
    limit: i64,
    from_src: &'static str,
}

#[derive(Deserialize)]
struct WeGameExpRankResponse {
    result: Option<WeGameResult>,
    ranks: Option<Vec<WeGameExpRankEntry>>,
}

#[derive(Deserialize)]
pub(super) struct WeGameResult {
    pub error_code: Option<i64>,
}

#[derive(Deserialize)]
struct WeGameExpRankEntry {
    rank: i64,
    // 条目中的大区为玩家所属服务器，分页大区为请求的榜单范围。
    #[allow(dead_code)]
    area: i64,
    exp: i64,
    name: String,
    total: i64,
    win: i64,
}

pub fn map_wegame_business_error(code: i64) -> HeroRankingFailure {
    match code {
        // 无会话状态下实测观察到的返回码（见 PROGRESS 2026-09-21），非官方错误码定义。
        8000102 => HeroRankingFailure::SessionRequired,
        // 沿用历史段位接口的分类方式；实盘错误码语义仍待核验。
        8000022 => HeroRankingFailure::VerificationRequired,
        _ => HeroRankingFailure::Upstream,
    }
}

pub fn map_http_status(status: u16) -> Result<(), HeroRankingFailure> {
    match status {
        200..=299 => Ok(()),
        401 => Err(HeroRankingFailure::SessionExpired),
        403 => Err(HeroRankingFailure::Unauthorized),
        429 => Err(HeroRankingFailure::RateLimited),
        _ => Err(HeroRankingFailure::Upstream),
    }
}

pub fn map_wegame_request_error(error: reqwest::Error) -> HeroRankingFailure {
    if error.is_timeout() {
        HeroRankingFailure::Timeout
    } else {
        HeroRankingFailure::Upstream
    }
}

pub(super) fn decode_page(
    bytes: &[u8],
    area: i64,
    champion: i64,
    offset: i64,
) -> Result<HeroRankingPage, HeroRankingFailure> {
    let payload: WeGameExpRankResponse =
        serde_json::from_slice(bytes).map_err(|_| HeroRankingFailure::SchemaChanged)?;
    let code = payload
        .result
        .and_then(|v| v.error_code)
        .ok_or(HeroRankingFailure::SchemaChanged)?;
    if code != 0 {
        return Err(map_wegame_business_error(code));
    }
    let ranks = payload.ranks.ok_or(HeroRankingFailure::SchemaChanged)?;
    if ranks.len() > 20
        || ranks.iter().enumerate().any(|(index, row)| {
            row.rank != offset + index as i64 + 1
                || row.name.trim().is_empty()
                || row.exp < 0
                || row.total < 0
                || row.win < 0
                || row.win > row.total
        })
    {
        return Err(HeroRankingFailure::SchemaChanged);
    }
    Ok(HeroRankingPage {
        area_id: area,
        champion_id: champion,
        offset,
        entries: ranks
            .into_iter()
            .map(|v| HeroRankingEntry {
                name: v.name,
                rank: v.rank,
                experience: v.exp,
                games: v.total,
                wins: v.win,
            })
            .collect(),
    })
}

pub struct WeGameHeroRankingProvider {
    client: Client,
    session: WeGameSessionState,
    #[cfg(test)]
    pub(super) test_url: Option<String>,
}

impl WeGameHeroRankingProvider {
    pub fn new(client: Client, session: WeGameSessionState) -> Self {
        Self {
            client,
            session,
            #[cfg(test)]
            test_url: None,
        }
    }
}

impl HeroRankingPageProvider for WeGameHeroRankingProvider {
    async fn get_page(
        &self,
        area_id: i64,
        champion_id: i64,
        offset: i64,
    ) -> Result<HeroRankingPage, HeroRankingError> {
        let session = self.session.snapshot().ok_or_else(|| {
            if self.session.status().age_seconds.is_some() {
                HeroRankingFailure::SessionExpired
            } else {
                HeroRankingFailure::SessionRequired
            }
        })?;
        let body = WeGameExpRankRequest {
            rank_type: "sid",
            set: 16,
            area: area_id,
            champion_id,
            offset,
            limit: 20,
            from_src: "lol_helper",
        };
        #[cfg(test)]
        let url = self.test_url.as_deref().unwrap_or(WEGAME_EXP_RANK_URL);
        #[cfg(not(test))]
        let url = WEGAME_EXP_RANK_URL;
        let request =
            apply_wegame_common_headers(self.client.post(url)).timeout(Duration::from_secs(6));
        let response = apply_wegame_session_headers(request, Some(&session))
            .json(&body)
            .send()
            .await
            .map_err(map_wegame_request_error)?;
        let status = response.status().as_u16();
        if status == 401 {
            self.session.invalidate();
        }
        map_http_status(status)?;
        let bytes = response.bytes().await.map_err(map_wegame_request_error)?;
        let page = decode_page(&bytes, area_id, champion_id, offset);
        if matches!(page, Err(HeroRankingFailure::SessionRequired)) {
            self.session.invalidate();
        }
        page
    }
}
