use super::{cache::HeroRankingPageCache, diagnostics::HeroRankingDiagnostics, types::*};
use std::sync::Mutex;

pub struct HeroRankingService<P> {
    pub(super) provider: P,
    pub(super) cache: Mutex<HeroRankingPageCache>,
    // 同一榜单的查询会串行化执行，以便并发视图复用已拉取的分页。
    boards: [tokio::sync::Mutex<()>; 64],
    network: tokio::sync::Semaphore,
    pub(super) diagnostics: Mutex<HeroRankingDiagnostics>,
}

impl<P> HeroRankingService<P> {
    pub fn new(provider: P) -> Self {
        Self {
            provider,
            cache: Mutex::new(HeroRankingPageCache::default()),
            boards: std::array::from_fn(|_| tokio::sync::Mutex::new(())),
            network: tokio::sync::Semaphore::new(2),
            diagnostics: Mutex::new(HeroRankingDiagnostics::default()),
        }
    }

    pub fn diagnostics(&self) -> HeroRankingDiagnostics {
        let (pages, negative) = self.cache.lock().unwrap().counts();
        let mut result = self.diagnostics.lock().unwrap().clone();
        result.cached_pages = pages;
        result.negative_entries = negative;
        result
    }
}

impl<P: HeroRankingPageProvider> HeroRankingProvider for HeroRankingService<P> {
    async fn get_player_ranking(
        &self,
        request: HeroRankingRequest,
    ) -> Result<HeroRankingResult, HeroRankingError> {
        let board = ((request.area_id as u64).wrapping_mul(31) + request.champion_id as u64)
            as usize
            % self.boards.len();
        let _guard = self.boards[board].lock().await;
        let mut result = HeroRankingResult::new(request.champion_id, request.area_id);
        if let Some(age) = self.cache.lock().unwrap().negative_age(&request) {
            result.cache.age_seconds = Some(age);
            return Ok(result);
        }
        for offset in [0, 20, 40, 60, 80] {
            let cached =
                self.cache
                    .lock()
                    .unwrap()
                    .get(request.area_id, request.champion_id, offset);
            let page = match cached {
                Some((page, age)) => {
                    result.cache.age_seconds = Some(result.cache.age_seconds.unwrap_or(0).max(age));
                    page
                }
                None => {
                    result.cache.hit = false;
                    let _permit = self
                        .network
                        .acquire()
                        .await
                        .map_err(|_| HeroRankingFailure::Upstream)?;
                    let page = self
                        .provider
                        .get_page(request.area_id, request.champion_id, offset)
                        .await?;
                    self.cache.lock().unwrap().insert(page.clone());
                    page
                }
            };
            if let Some(entry) = page.entries.iter().find(|entry| {
                super::super::wegame_name_matches(
                    Some(&entry.name),
                    &request.game_name,
                    request.tag_line.as_deref(),
                )
            }) {
                result.status = "available";
                result.placements.push(HeroRankingPlacement {
                    scope: "server",
                    scope_label: super::super::wegame_area_name(request.area_id).to_owned(),
                    area_id: request.area_id,
                    rank: entry.rank,
                    experience: entry.experience,
                    games: entry.games,
                    wins: entry.wins,
                });
                return Ok(result);
            }
        }
        // 仅在五页完整扫描全部成功后，才可写入此缓存。
        self.cache.lock().unwrap().insert_negative(&request);
        Ok(result)
    }
}
