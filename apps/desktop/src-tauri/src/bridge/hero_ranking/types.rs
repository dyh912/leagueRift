use serde::Serialize;

#[derive(Clone)]
pub struct HeroRankingRequest {
    pub game_name: String,
    pub tag_line: Option<String>,
    pub champion_id: i64,
    pub area_id: i64,
}

#[derive(Clone)]
pub struct HeroRankingPage {
    pub area_id: i64,
    pub champion_id: i64,
    pub offset: i64,
    pub entries: Vec<HeroRankingEntry>,
}

#[derive(Clone)]
pub struct HeroRankingEntry {
    pub name: String,
    pub rank: i64,
    pub experience: i64,
    pub games: i64,
    pub wins: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroRankingPlacement {
    pub scope: &'static str,
    pub scope_label: String,
    pub area_id: i64,
    pub rank: i64,
    pub experience: i64,
    pub games: i64,
    pub wins: i64,
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroRankingCacheInfo {
    pub hit: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub age_seconds: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroRankingResult {
    pub status: &'static str,
    pub source: &'static str,
    pub champion_id: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub region: Option<String>,
    pub placements: Vec<HeroRankingPlacement>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
    pub cache: HeroRankingCacheInfo,
    pub checked_at: String,
}

impl HeroRankingResult {
    pub fn new(champion_id: i64, area_id: i64) -> Self {
        Self {
            status: "not-found",
            source: "wegame",
            champion_id,
            region: Some(super::super::wegame_area_name(area_id).to_owned()),
            placements: Vec::new(),
            reason: None,
            cache: HeroRankingCacheInfo {
                hit: true,
                age_seconds: Some(0),
            },
            checked_at: super::super::now_iso8601(),
        }
    }

    pub fn unavailable(
        champion_id: i64,
        region: Option<String>,
        failure: HeroRankingFailure,
    ) -> Self {
        let mut result = Self::new(champion_id, 0);
        result.status = "unavailable";
        result.region = region;
        result.reason = Some(failure.reason());
        result.cache = HeroRankingCacheInfo::default();
        result
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HeroRankingFailure {
    SessionRequired,
    SessionExpired,
    VerificationRequired,
    Unauthorized,
    Timeout,
    RateLimited,
    Upstream,
    SchemaChanged,
    UnsupportedRegion,
}

pub type HeroRankingError = HeroRankingFailure;

impl HeroRankingFailure {
    pub fn reason(self) -> &'static str {
        match self {
            Self::SessionRequired => "session-required",
            Self::SessionExpired => "session-expired",
            Self::VerificationRequired => "verification-required",
            Self::Unauthorized => "unauthorized",
            Self::Timeout => "timeout",
            Self::RateLimited => "rate-limited",
            Self::Upstream => "upstream",
            Self::SchemaChanged => "schema-changed",
            Self::UnsupportedRegion => "unsupported-region",
        }
    }
}

// 使用原生 async trait，使该本地静态分发提供者无需引入额外依赖。
pub trait HeroRankingProvider {
    async fn get_player_ranking(
        &self,
        request: HeroRankingRequest,
    ) -> Result<HeroRankingResult, HeroRankingError>;
}

pub trait HeroRankingPageProvider {
    async fn get_page(
        &self,
        area_id: i64,
        champion_id: i64,
        offset: i64,
    ) -> Result<HeroRankingPage, HeroRankingError>;
}
