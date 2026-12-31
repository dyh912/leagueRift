#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggRankingsRequest {
    region: String,
    mode: String,
    tier: String,
    version: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggRankingsDto {
    meta: OpggMetaDto,
    rows: Vec<OpggRankingRowDto>,
}

#[derive(Clone, Serialize)]
struct OpggRankingRowDto {
    position: String,
    #[serde(flatten)]
    champion: OpggChampionDto,
}

struct OpggRankingEntry {
    data: OpggRankingsDto,
    fetched_at: Instant,
}

type OpggRankingSlot = std::sync::Arc<tokio::sync::Mutex<Option<OpggRankingEntry>>>;
type OpggRankingCache = tokio::sync::Mutex<HashMap<String, OpggRankingSlot>>;

fn opgg_statistics_query(mode: &str, tier: &str, version: &str) -> Vec<(String, String)> {
    if mode == "hextech_aram" {
        return Vec::new();
    }
    let mut query = vec![("version".to_owned(), version.to_owned())];
    if mode != "arena" {
        query.push(("tier".to_owned(), tier.to_owned()));
    }
    query
}

fn normalize_opgg_champion_stats(id: i64, stats: &Value) -> OpggChampionDto {
    let statistic = opgg_statistic(stats);
    let tier_data = stats.get("tier_data").unwrap_or(stats);
    OpggChampionDto {
        id,
        tier: opgg_i64(tier_data, &["tier"]).or_else(|| opgg_i64(stats, &["tier"])),
        tier_rank: opgg_i64(tier_data, &["rank", "tier_rank", "tierRank"])
            .or_else(|| opgg_i64(stats, &["rank"])),
        win_rate: statistic.win_rate,
        pick_rate: statistic.pick_rate,
        ban_rate: opgg_rate(stats, &["ban_rate", "banRate"]),
        sample_size: (statistic.play > 0).then_some(statistic.play),
        average_place: opgg_f64(stats, &["total_place"])
            .filter(|total| {
                total.is_finite() && *total >= statistic.play as f64 && statistic.play > 0
            })
            .map(|total| total / statistic.play as f64),
        first_place_rate: opgg_i64(stats, &["first_place"])
            .filter(|first| *first >= 0 && *first <= statistic.play && statistic.play > 0)
            .map(|first| first as f64 / statistic.play as f64),
    }
}

fn normalize_opgg_ranking_rows(raw: &Value, mode: &str) -> Result<Vec<OpggRankingRowDto>, String> {
    let champions = raw
        .get("data")
        .and_then(Value::as_array)
        .ok_or_else(|| "OPGG_SCHEMA: OP.GG 英雄榜缺少数据列表".to_owned())?;
    let mut rows = Vec::new();
    let mut seen = HashSet::new();
    for entry in champions {
        let Some(id) = opgg_i64(entry, &["id"]).filter(|id| *id > 0) else {
            continue;
        };
        let mut push_stats = |position: &str, stats: &Value| {
            let champion = normalize_opgg_champion_stats(id, stats);
            if champion.sample_size.is_some() && seen.insert((id, position.to_owned())) {
                rows.push(OpggRankingRowDto {
                    position: position.to_owned(),
                    champion,
                });
            }
        };
        if mode == "ranked" {
            for lane in entry
                .get("positions")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
            {
                let Some(position) = lane.get("name").and_then(Value::as_str) else {
                    continue;
                };
                let position = position.to_ascii_lowercase();
                if let Some(stats) = lane.get("stats").filter(|_| {
                    matches!(
                        position.as_str(),
                        "top" | "jungle" | "mid" | "adc" | "support"
                    )
                }) {
                    push_stats(&position, stats);
                }
            }
        } else if let Some(stats) = entry.get("average_stats") {
            push_stats("none", stats);
        }
    }
    Ok(rows)
}

impl OpggProvider {
    async fn load_rankings(
        &self,
        request: &OpggRankingsRequest,
    ) -> Result<OpggRankingsDto, String> {
        let key = format!(
            "{}:{}:{}:{}",
            request.region,
            request.mode,
            request.tier,
            request.version.as_deref().unwrap_or("")
        );
        let slot = {
            let mut cache = self.rankings.lock().await;
            if cache.len() >= 32 && !cache.contains_key(&key) {
                let oldest = cache
                    .iter()
                    .filter(|(_, slot)| std::sync::Arc::strong_count(slot) == 1)
                    .min_by_key(|(_, slot)| {
                        slot.try_lock()
                            .ok()
                            .and_then(|entry| entry.as_ref().map(|entry| entry.fetched_at))
                    })
                    .map(|(key, _)| key.clone());
                if let Some(oldest) = oldest {
                    cache.remove(&oldest);
                }
            }
            cache.entry(key).or_default().clone()
        };
        let mut cached = slot.lock().await;
        if let Some(entry) = cached
            .as_ref()
            .filter(|entry| entry.fetched_at.elapsed() <= OPGG_CHAMPION_CACHE_TTL)
        {
            let mut data = entry.data.clone();
            data.meta.freshness = "cache".to_owned();
            return Ok(data);
        }
        match self.fetch_rankings(request).await {
            Ok(data) => {
                *cached = Some(OpggRankingEntry {
                    data: data.clone(),
                    fetched_at: Instant::now(),
                });
                Ok(data)
            }
            Err(error) => {
                let Some(entry) = cached
                    .as_ref()
                    .filter(|entry| entry.fetched_at.elapsed() <= OPGG_STALE_MAX_AGE)
                else {
                    return Err(error);
                };
                let mut data = entry.data.clone();
                data.meta.freshness = "stale-cache".to_owned();
                Ok(data)
            }
        }
    }

    async fn fetch_rankings(
        &self,
        request: &OpggRankingsRequest,
    ) -> Result<OpggRankingsDto, String> {
        let version = match &request.version {
            Some(version) => version.clone(),
            None => self
                .get_versions(&request.region, &request.mode)
                .await?
                .into_iter()
                .next()
                .ok_or_else(|| "OP.GG 没有可用游戏版本".to_owned())?,
        };
        let raw = self
            .request_json(
                &format!("/api/{}/champions/{}", request.region, request.mode),
                &opgg_statistics_query(&request.mode, &request.tier, &version),
            )
            .await?;
        let rows = normalize_opgg_ranking_rows(&raw, &request.mode)?;
        Ok(OpggRankingsDto {
            meta: OpggMetaDto {
                source: "op.gg",
                fetched_at: unix_millis(),
                freshness: "live".to_owned(),
                version,
                region: request.region.clone(),
                mode: request.mode.clone(),
                position: "none".to_owned(),
                tier: request.tier.clone(),
            },
            rows,
        })
    }
}

#[tauri::command]
pub async fn get_opgg_rankings(
    mut request: OpggRankingsRequest,
) -> Result<OpggRankingsDto, BridgeError> {
    if request.mode == "hextech_aram" {
        return Err(BridgeError::LeagueClientRequest(
            "海克斯大乱斗只提供英雄强化数据".to_owned(),
        ));
    }
    if request.mode == "arena" {
        request.tier = "all".to_owned();
    }
    validate_opgg_request(&OpggChampionAssistantRequest {
        champion_id: 1,
        position: if request.mode == "ranked" {
            "top"
        } else {
            "none"
        }
        .to_owned(),
        mode: request.mode.clone(),
        region: request.region.clone(),
        tier: request.tier.clone(),
        version: request.version.clone(),
    })
    .map_err(BridgeError::LeagueClientRequest)?;
    opgg_provider()
        .load_rankings(&request)
        .await
        .map_err(BridgeError::LeagueClientRequest)
}
