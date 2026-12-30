use super::types::{HeroRankingPage, HeroRankingRequest};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

type PageKey = (i64, i64, i64);
type PlayerKey = (i64, i64, String, Option<String>);
pub const PAGE_TTL: Duration = Duration::from_secs(20 * 60);
const NOT_FOUND_TTL: Duration = Duration::from_secs(5 * 60);

struct CachedHeroRankingPage {
    page: HeroRankingPage,
    stored_at: Instant,
    expires_at: Instant,
}

#[derive(Default)]
pub struct HeroRankingPageCache {
    pages: HashMap<PageKey, CachedHeroRankingPage>,
    not_found: HashMap<PlayerKey, (Instant, Instant)>,
}

fn player_key(request: &HeroRankingRequest) -> PlayerKey {
    (
        request.area_id,
        request.champion_id,
        request.game_name.trim().to_ascii_lowercase(),
        request
            .tag_line
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_ascii_lowercase),
    )
}

impl HeroRankingPageCache {
    pub fn get(&mut self, area: i64, champion: i64, offset: i64) -> Option<(HeroRankingPage, u64)> {
        self.prune();
        self.pages
            .get(&(area, champion, offset))
            .map(|entry| (entry.page.clone(), entry.stored_at.elapsed().as_secs()))
    }

    pub fn insert(&mut self, page: HeroRankingPage) {
        self.prune();
        if self.pages.len() >= 1024 {
            if let Some(key) = self
                .pages
                .iter()
                .min_by_key(|(_, v)| v.stored_at)
                .map(|(k, _)| *k)
            {
                self.pages.remove(&key);
                // 缓存淘汰会破坏负缓存条目所依赖的“全量扫描”前提。
                self.not_found.clear();
            }
        }
        let now = Instant::now();
        self.pages.insert(
            (page.area_id, page.champion_id, page.offset),
            CachedHeroRankingPage {
                page,
                stored_at: now,
                expires_at: now + PAGE_TTL,
            },
        );
    }

    pub fn negative_age(&mut self, request: &HeroRankingRequest) -> Option<u64> {
        self.prune();
        self.not_found
            .get(&player_key(request))
            .map(|(stored, _)| stored.elapsed().as_secs())
    }

    pub fn insert_negative(&mut self, request: &HeroRankingRequest) {
        self.prune();
        // 负缓存条目的有效期不得长于其完整扫描所依赖的任意分页。
        let now = Instant::now();
        let expires = (0..5)
            .filter_map(|page| {
                self.pages
                    .get(&(request.area_id, request.champion_id, page * 20))
                    .map(|v| v.expires_at)
            })
            .min()
            .unwrap_or(now)
            .min(now + NOT_FOUND_TTL);
        if self.not_found.len() >= 4096 {
            if let Some(key) = self
                .not_found
                .iter()
                .min_by_key(|(_, v)| v.0)
                .map(|(k, _)| k.clone())
            {
                self.not_found.remove(&key);
            }
        }
        self.not_found.insert(player_key(request), (now, expires));
    }

    pub fn counts(&mut self) -> (usize, usize) {
        self.prune();
        (self.pages.len(), self.not_found.len())
    }

    fn prune(&mut self) {
        let now = Instant::now();
        self.pages.retain(|_, v| v.expires_at > now);
        self.not_found.retain(|_, (_, expires)| *expires > now);
    }

    #[cfg(test)]
    pub fn expire_all(&mut self) {
        for page in self.pages.values_mut() {
            page.expires_at = Instant::now();
        }
        for (_, expires) in self.not_found.values_mut() {
            *expires = Instant::now();
        }
    }
}
