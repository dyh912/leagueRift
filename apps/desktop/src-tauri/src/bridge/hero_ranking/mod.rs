mod cache;
mod diagnostics;
mod service;
pub mod types;
mod wegame_provider;

use super::{BridgeError, WeGameSessionState, http_clients, valid_display_field, wegame_area_id};
pub use diagnostics::HeroRankingDiagnostics;
use service::HeroRankingService;
pub use types::{HeroRankingFailure, HeroRankingResult};
use types::{HeroRankingProvider, HeroRankingRequest};
use wegame_provider::WeGameHeroRankingProvider;
pub use wegame_provider::{map_wegame_business_error, map_wegame_request_error};

fn production_service(
    state: &WeGameSessionState,
) -> &'static HeroRankingService<WeGameHeroRankingProvider> {
    static SERVICE: std::sync::OnceLock<HeroRankingService<WeGameHeroRankingProvider>> =
        std::sync::OnceLock::new();
    SERVICE.get_or_init(|| {
        HeroRankingService::new(WeGameHeroRankingProvider::new(
            http_clients().external.clone(),
            state.clone(),
        ))
    })
}

pub async fn query_player_ranking(
    state: &WeGameSessionState,
    game_name: String,
    tag_line: Option<String>,
    champion_id: i64,
    region: Option<String>,
    platform_id: Option<String>,
) -> Result<HeroRankingResult, BridgeError> {
    if !valid_display_field(&game_name, 64)
        || tag_line
            .as_deref()
            .is_some_and(|v| !valid_display_field(v, 32))
        || !(1..=9999).contains(&champion_id)
    {
        return Err(BridgeError::LeagueClientRequest(
            "invalid hero ranking request".to_owned(),
        ));
    }
    let service = production_service(state);
    let Some(area_id) = wegame_area_id(platform_id.as_deref(), region.as_deref()) else {
        let result = HeroRankingResult::unavailable(
            champion_id,
            region,
            HeroRankingFailure::UnsupportedRegion,
        );
        service.diagnostics.lock().unwrap().last_result = Some(result.clone());
        return Ok(result);
    };
    let mut combined = HeroRankingResult::new(champion_id, area_id);
    for area in [area_id, 31] {
        if area == 31 && combined.placements.iter().any(|p| p.area_id == 31) {
            break;
        }
        let query = HeroRankingRequest {
            game_name: game_name.clone(),
            tag_line: tag_line.clone(),
            champion_id,
            area_id: area,
        };
        match service.get_player_ranking(query).await {
            Ok(result) => {
                combined.cache.hit &= result.cache.hit;
                combined.cache.age_seconds = Some(
                    combined
                        .cache
                        .age_seconds
                        .unwrap_or(0)
                        .max(result.cache.age_seconds.unwrap_or(0)),
                );
                combined
                    .placements
                    .extend(result.placements.into_iter().map(|mut p| {
                        if area != area_id {
                            p.scope = "national";
                        }
                        p
                    }));
            }
            Err(failure) => {
                combined.cache.hit = false;
                combined.reason = Some(failure.reason());
                // 鉴权或上游条件失败时，不再重试其他榜单范围。
                break;
            }
        }
        if area_id == 31 {
            break;
        }
    }
    combined.status = if !combined.placements.is_empty() {
        "available"
    } else if combined.reason.is_some() {
        "unavailable"
    } else {
        "not-found"
    };
    service.diagnostics.lock().unwrap().last_result = Some(combined.clone());
    Ok(combined)
}

#[tauri::command]
pub async fn get_hero_ranking(
    state: tauri::State<'_, WeGameSessionState>,
    game_name: String,
    tag_line: Option<String>,
    champion_id: i64,
    region: Option<String>,
    platform_id: Option<String>,
) -> Result<HeroRankingResult, BridgeError> {
    query_player_ranking(
        &state,
        game_name,
        tag_line,
        champion_id,
        region,
        platform_id,
    )
    .await
}

#[tauri::command]
pub fn get_hero_ranking_diagnostics(
    state: tauri::State<'_, WeGameSessionState>,
) -> HeroRankingDiagnostics {
    production_service(&state).diagnostics()
}
