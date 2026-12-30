use serde::Serialize;

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeroRankingDiagnostics {
    pub cached_pages: usize,
    pub negative_entries: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_result: Option<super::types::HeroRankingResult>,
}
