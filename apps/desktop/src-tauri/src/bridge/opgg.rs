const OPGG_BASE_URL: &str = "https://lol-api-champion.op.gg";
const OPGG_CHAMPION_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const OPGG_METADATA_CACHE_TTL: Duration = Duration::from_secs(6 * 60 * 60);
const OPGG_STALE_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggChampionAssistantRequest {
    pub champion_id: i64,
    pub position: String,
    pub mode: String,
    pub region: String,
    pub tier: String,
    pub version: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggChampionAssistantDto {
    pub meta: OpggMetaDto,
    pub champion: OpggChampionDto,
    pub matchups: OpggMatchupsDto,
    pub runes: Vec<OpggRuneBuildDto>,
    pub spells: Vec<OpggSpellBuildDto>,
    pub skills: Vec<OpggSkillBuildDto>,
    pub items: OpggItemsDto,
    pub synergies: Vec<OpggSynergyDto>,
    pub augments: Vec<OpggAugmentBuildDto>,
    pub kiwi_augments: Vec<OpggKiwiAugmentDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggMetaDto {
    pub source: &'static str,
    pub fetched_at: u64,
    pub freshness: String,
    pub version: String,
    pub region: String,
    pub mode: String,
    pub position: String,
    pub tier: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggChampionDto {
    pub id: i64,
    pub tier: Option<i64>,
    pub tier_rank: Option<i64>,
    pub win_rate: Option<f64>,
    pub pick_rate: Option<f64>,
    pub ban_rate: Option<f64>,
    pub sample_size: Option<i64>,
    pub average_place: Option<f64>,
    pub first_place_rate: Option<f64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggMatchupsDto {
    pub difficult: Vec<OpggMatchupDto>,
    pub favorable: Vec<OpggMatchupDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggStatisticDto {
    pub play: i64,
    pub wins: Option<i64>,
    pub win_rate: Option<f64>,
    pub pick_rate: Option<f64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggMatchupDto {
    pub champion_id: i64,
    pub current_champion_win_rate: f64,
    pub games: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggRuneBuildDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub primary_page_id: i64,
    pub primary_rune_ids: Vec<i64>,
    pub secondary_page_id: i64,
    pub secondary_rune_ids: Vec<i64>,
    pub stat_mod_ids: Vec<i64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggSpellBuildDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub ids: Vec<i64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggSkillBuildDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub ids: Vec<i64>,
    pub order: Vec<i64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggItemBuildDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub ids: Vec<i64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggItemsDto {
    pub starter: Vec<OpggItemBuildDto>,
    pub boots: Vec<OpggItemBuildDto>,
    pub core: Vec<OpggItemBuildDto>,
    pub last: Vec<OpggItemBuildDto>,
    pub prismatic: Vec<OpggItemBuildDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggSynergyDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub champion_id: i64,
}

#[derive(Clone, Deserialize)]
struct OpggRawResponse {
    #[serde(default)]
    data: Value,
}

#[derive(Clone)]
struct OpggCacheEntry {
    data: OpggChampionAssistantDto,
    fetched_at: Instant,
    #[cfg(test)]
    test_age: Option<Duration>,
}

impl OpggCacheEntry {
    fn age(&self) -> Duration {
        #[cfg(test)]
        if let Some(age) = self.test_age { return age; }
        self.fetched_at.elapsed()
    }
}

type OpggInflight = futures_util::future::Shared<
    futures_util::future::BoxFuture<'static, Result<OpggChampionAssistantDto, String>>,
>;

struct OpggProvider {
    base_url: String,
    client: Client,
    cache: tokio::sync::Mutex<HashMap<String, OpggCacheEntry>>,
    versions_cache: tokio::sync::Mutex<HashMap<String, (Vec<String>, Instant)>>,
    tiers_cache: tokio::sync::Mutex<HashMap<String, (Value, Instant)>>,
    inflight: tokio::sync::Mutex<HashMap<String, OpggInflight>>,
    permits: std::sync::Arc<tokio::sync::Semaphore>,
}

static OPGG_PROVIDER: OnceLock<std::sync::Arc<OpggProvider>> = OnceLock::new();

fn opgg_provider() -> std::sync::Arc<OpggProvider> {
    OPGG_PROVIDER
        .get_or_init(|| {
            std::sync::Arc::new(OpggProvider {
                base_url: OPGG_BASE_URL.to_owned(),
                client: Client::builder()
                    .timeout(Duration::from_secs(8))
                    .user_agent("LeagueRift/0.7 OPGG Assistant")
                    .build()
                    .expect("OP.GG HTTP client must build"),
                cache: tokio::sync::Mutex::new(HashMap::new()),
                versions_cache: tokio::sync::Mutex::new(HashMap::new()),
                tiers_cache: tokio::sync::Mutex::new(HashMap::new()),
                inflight: tokio::sync::Mutex::new(HashMap::new()),
                permits: std::sync::Arc::new(tokio::sync::Semaphore::new(2)),
            })
        })
        .clone()
}

impl OpggProvider {
    async fn get_versions(&self, region: &str, mode: &str) -> Result<Vec<String>, String> {
        let key = format!("{region}:{mode}");
        if let Some((versions, fetched_at)) = self.versions_cache.lock().await.get(&key).cloned() {
            if fetched_at.elapsed() <= OPGG_METADATA_CACHE_TTL {
                return Ok(versions);
            }
        }
        let value = self
            .request_json(&format!("/api/{region}/champions/{mode}/versions"), &[] as &[(String, String)])
            .await?;
        let array = value
            .get("data")
            .and_then(|value| value.as_array())
            .or_else(|| value.as_array())
            .ok_or_else(|| "OP.GG versions response has no data".to_owned())?;
        let versions = array
            .iter()
            .filter_map(|value| value.as_str().map(ToOwned::to_owned))
            .collect::<Vec<_>>();
        self.versions_cache.lock().await.insert(key, (versions.clone(), Instant::now()));
        Ok(versions)
    }

    async fn get_tiers(&self, tier_type: &str) -> Result<Value, String> {
        let key = tier_type.to_owned();
        if let Some((tiers, fetched_at)) = self.tiers_cache.lock().await.get(&key).cloned() {
            if fetched_at.elapsed() <= OPGG_METADATA_CACHE_TTL {
                return Ok(tiers);
            }
        }
        let tiers = self.request_json("/api/contents/tiers", &[("type".to_owned(), tier_type.to_owned())]).await?;
        self.tiers_cache.lock().await.insert(key, (tiers.clone(), Instant::now()));
        Ok(tiers)
    }

    async fn get_champion(
        &self,
        request: &OpggChampionAssistantRequest,
        version: &str,
    ) -> Result<OpggRawResponse, String> {
        let path = match request.mode.as_str() {
            "hextech_aram" => format!("/api/contents/stats/champions/{}/aram-augments", request.champion_id),
            "arena" => format!("/api/{}/champions/arena/{}", request.region, request.champion_id),
            "aram" => format!("/api/{}/champions/aram/{}/none", request.region, request.champion_id),
            _ => format!(
                "/api/{}/champions/{}/{}/{}",
                request.region, request.mode, request.champion_id, request.position
            ),
        };
        let query = vec![
            ("tier".to_owned(), request.tier.clone()),
            ("version".to_owned(), version.to_owned()),
        ];
        let value = self.request_json(&path, &query).await?;
        serde_json::from_value(value).map_err(|error| format!("OP.GG champion response invalid: {error}"))
    }

    async fn request_json(&self, path: &str, query: &[(String, String)]) -> Result<Value, String> {
        let _permit = self
            .permits
            .acquire()
            .await
            .map_err(|_| "OP.GG request limiter closed".to_owned())?;
        let mut url = format!("{}{path}", self.base_url);
        if !query.is_empty() {
            let query_string = query
                .iter()
                .map(|(key, value)| format!("{key}={value}"))
                .collect::<Vec<_>>()
                .join("&");
            url.push('?');
            url.push_str(&query_string);
        }
        self.client
            .get(url)
            .send()
            .await
            .map_err(|error| format!("OP.GG request failed: {error}"))?
            .error_for_status()
            .map_err(|error| format!("OP.GG returned HTTP {}", error.status().map(|status| status.as_u16()).unwrap_or_default()))?
            .json::<Value>()
            .await
            .map_err(|error| format!("OP.GG response decode failed: {error}"))
    }

    async fn load(
        self: std::sync::Arc<Self>,
        request: OpggChampionAssistantRequest,
        version: String,
    ) -> Result<OpggChampionAssistantDto, String> {
        let key = opgg_cache_key(&request, &version);
        if let Some(entry) = self.cache.lock().await.get(&key).cloned() {
            if entry.age() <= OPGG_CHAMPION_CACHE_TTL {
                return Ok(with_freshness(entry.data, "cache"));
            }
        }

        let mut inflight = self.inflight.lock().await;
        if let Some(future) = inflight.get(&key).cloned() {
            drop(inflight);
            return future.await;
        }

        let provider = self.clone();
        let request_for_future = request.clone();
        let version_for_future = version.clone();
        let future = async move {
            let fetched_at = Instant::now();
            let result = provider
                .get_champion(&request_for_future, &version_for_future)
                .await
                .and_then(|raw| normalize_opgg_champion(raw, &request_for_future, &version_for_future));
            match result {
                Ok(mut data) => {
                    data.meta.fetched_at = unix_millis();
                    provider.cache.lock().await.insert(
                        opgg_cache_key(&request_for_future, &version_for_future),
                        OpggCacheEntry { data: data.clone(), fetched_at, #[cfg(test)] test_age: None },
                    );
                    Ok(data)
                }
                Err(error) => {
                    let stale = provider
                        .cache
                        .lock()
                        .await
                        .get(&opgg_cache_key(&request_for_future, &version_for_future))
                        .cloned()
                        .filter(|entry| entry.age() <= OPGG_STALE_MAX_AGE);
                    stale
                        .map(|entry| with_freshness(entry.data, "stale-cache"))
                        .ok_or(error)
                }
            }
        }
        .boxed()
        .shared();
        inflight.insert(key.clone(), future.clone());
        drop(inflight);
        let result = future.await;
        self.inflight.lock().await.remove(&key);
        result
    }

    async fn cached_version_for_request(&self, request: &OpggChampionAssistantRequest) -> Option<String> {
        let prefix = format!("{}:{}:{}:{}:{}:", request.region, request.mode, request.champion_id, request.position, request.tier);
        self.cache
            .lock()
            .await
            .iter()
            .filter(|(key, _)| key.starts_with(&prefix))
            .max_by_key(|(_, entry)| entry.fetched_at)
            .map(|(_, entry)| entry.data.meta.version.clone())
    }
}

fn opgg_cache_key(request: &OpggChampionAssistantRequest, version: &str) -> String {
    format!(
        "{}:{}:{}:{}:{}:{}",
        request.region, request.mode, request.champion_id, request.position, request.tier, version
    )
}

fn with_freshness(mut data: OpggChampionAssistantDto, freshness: &str) -> OpggChampionAssistantDto {
    data.meta.freshness = freshness.to_owned();
    data
}

fn unix_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

fn opgg_value<'a>(value: &'a Value, keys: &[&str]) -> Option<&'a Value> {
    keys.iter().find_map(|key| value.get(*key))
}

fn opgg_i64(value: &Value, keys: &[&str]) -> Option<i64> {
    opgg_value(value, keys).and_then(|field| {
        field.as_i64().or_else(|| field.as_u64().and_then(|number| i64::try_from(number).ok())).or_else(|| {
            field.as_str().and_then(|text| text.trim().parse::<i64>().ok())
        })
    })
}

fn opgg_f64(value: &Value, keys: &[&str]) -> Option<f64> {
    opgg_value(value, keys).and_then(|field| {
        field.as_f64().or_else(|| field.as_str().and_then(|text| text.trim().parse::<f64>().ok()))
    })
}

fn opgg_rate(value: &Value, keys: &[&str]) -> Option<f64> {
    opgg_f64(value, keys).map(|number| if number > 1.0 { number / 100.0 } else { number }).filter(|rate| rate.is_finite() && (0.0..=1.0).contains(rate))
}

fn opgg_ids(value: &Value, keys: &[&str]) -> Vec<i64> {
    opgg_value(value, keys)
        .and_then(Value::as_array)
        .map(|items| items.iter().filter_map(|item| item.as_i64().or_else(|| item.as_str()?.parse().ok())).filter(|id| *id > 0).collect())
        .unwrap_or_default()
}

fn opgg_statistic(value: &Value) -> OpggStatisticDto {
    let play = opgg_i64(value, &["play", "games", "sample_size", "sampleSize"]).unwrap_or_default().max(0);
    let explicit_rate = opgg_rate(value, &["win_rate", "winRate"]);
    let wins = opgg_i64(value, &["wins", "win"]).filter(|wins| *wins >= 0 && *wins <= play);
    OpggStatisticDto {
        play,
        wins,
        win_rate: explicit_rate.or_else(|| wins.filter(|_| play > 0).map(|wins| wins as f64 / play as f64)),
        pick_rate: opgg_rate(value, &["pick_rate", "pickRate"]),
    }
}

fn opgg_build_value(value: &Value) -> &Value {
    value
        .get("builds")
        .and_then(Value::as_array)
        .and_then(|builds| builds.first())
        .unwrap_or(value)
}

fn normalize_runes(data: &Value) -> Vec<OpggRuneBuildDto> {
    data.get("runes").and_then(Value::as_array).map_or(&[] as &[Value], |values| values.as_slice()).iter().map(|value| {
        let build = opgg_build_value(value);
        OpggRuneBuildDto {
            statistic: opgg_statistic(value),
            primary_page_id: opgg_i64(value, &["primary_page_id", "primaryPageId"]).or_else(|| opgg_i64(build, &["primary_page_id", "primaryPageId"])).unwrap_or_default(),
            primary_rune_ids: { let ids = opgg_ids(value, &["primary_rune_ids", "primaryRuneIds"]); if ids.is_empty() { opgg_ids(build, &["primary_rune_ids", "primaryRuneIds"]) } else { ids } },
            secondary_page_id: opgg_i64(value, &["secondary_page_id", "secondaryPageId"]).or_else(|| opgg_i64(build, &["secondary_page_id", "secondaryPageId"])).unwrap_or_default(),
            secondary_rune_ids: { let ids = opgg_ids(value, &["secondary_rune_ids", "secondaryRuneIds"]); if ids.is_empty() { opgg_ids(build, &["secondary_rune_ids", "secondaryRuneIds"]) } else { ids } },
            stat_mod_ids: { let ids = opgg_ids(value, &["stat_mod_ids", "statModIds"]); if ids.is_empty() { opgg_ids(build, &["stat_mod_ids", "statModIds"]) } else { ids } },
        }
    }).filter(|build| build.primary_page_id > 0 && !build.primary_rune_ids.is_empty()).collect()
}

fn normalize_spells(data: &Value) -> Vec<OpggSpellBuildDto> {
    data.get("summoner_spells").and_then(Value::as_array).map_or(&[] as &[Value], |values| values.as_slice()).iter().map(|value| OpggSpellBuildDto {
        statistic: opgg_statistic(value),
        ids: opgg_ids(value, &["ids"]),
    }).filter(|build| build.ids.len() >= 2).collect()
}

fn normalize_skills(data: &Value) -> Vec<OpggSkillBuildDto> {
    let values = data.get("skill_masteries").and_then(Value::as_array).or_else(|| data.get("skills").and_then(Value::as_array)).map_or(&[] as &[Value], |values| values.as_slice());
    values.iter().map(|value| {
        let build = opgg_build_value(value);
        let order = opgg_skill_ids(value, "order");
        let order = if order.is_empty() { opgg_skill_ids(build, "order") } else { order };
        let ids = opgg_skill_ids(value, "ids");
        let ids = if ids.is_empty() { opgg_skill_ids(build, "ids") } else { ids };
        OpggSkillBuildDto { statistic: opgg_statistic(if build.get("play").is_some() { build } else { value }), ids, order }
    }).filter(|build| !build.order.is_empty()).collect()
}

fn normalize_items(data: &Value, key: &str) -> Vec<OpggItemBuildDto> {
    data.get(key).and_then(Value::as_array).map_or(&[] as &[Value], |values| values.as_slice()).iter().map(|value| OpggItemBuildDto {
        statistic: opgg_statistic(value),
        ids: { let mut ids = opgg_ids(value, &["ids"]); let mut seen = HashSet::new(); ids.retain(|id| seen.insert(*id)); ids },
    }).filter(|build| !build.ids.is_empty()).collect()
}

fn normalize_matchups(data: &Value, request: &OpggChampionAssistantRequest) -> OpggMatchupsDto {
    let counters_from_positions = |positions: Option<&Value>| {
        positions
            .and_then(Value::as_array)
            .and_then(|positions| {
                positions.iter().find(|position| {
                    opgg_value(position, &["position", "name", "key"])
                        .and_then(Value::as_str)
                        .is_some_and(|value| value.eq_ignore_ascii_case(&request.position))
                })
            })
            .and_then(|position| position.get("counters"))
            .and_then(Value::as_array)
            .cloned()
    };
    let counters = data.get("counters").and_then(Value::as_array).cloned()
        .or_else(|| counters_from_positions(data.get("positions")))
        .or_else(|| counters_from_positions(data.get("summary").and_then(|summary| summary.get("positions"))))
        .unwrap_or_default();
    let mut matchups = counters.iter().filter_map(|value| {
        let champion_id = opgg_i64(value, &["champion_id", "championId", "id"])?;
        let statistic = opgg_statistic(value);
        let opponent_rate = opgg_rate(value, &["opponent_win_rate", "opponentWinRate"]);
        let current_rate = opgg_rate(value, &["current_champion_win_rate", "currentChampionWinRate", "win_rate", "winRate"])
            .or_else(|| opponent_rate.map(|rate| 1.0 - rate))
            .or(statistic.win_rate)?;
        Some(OpggMatchupDto { champion_id, current_champion_win_rate: current_rate, games: statistic.play })
    }).collect::<Vec<_>>();
    matchups.sort_by(|left, right| left.current_champion_win_rate.partial_cmp(&right.current_champion_win_rate).unwrap_or(std::cmp::Ordering::Equal));
    let difficult = matchups.iter().filter(|item| item.current_champion_win_rate < 0.5).cloned().collect();
    let mut favorable = matchups.iter().filter(|item| item.current_champion_win_rate > 0.5).cloned().collect::<Vec<_>>();
    favorable.sort_by(|left, right| right.current_champion_win_rate.partial_cmp(&left.current_champion_win_rate).unwrap_or(std::cmp::Ordering::Equal));
    
    OpggMatchupsDto { difficult, favorable }
}

fn normalize_opgg_champion(
    raw: OpggRawResponse,
    request: &OpggChampionAssistantRequest,
    version: &str,
) -> Result<OpggChampionAssistantDto, String> {
    let data = raw.data;
    let data = data.get("data").unwrap_or(&data);
    if request.mode == "hextech_aram" {
        return normalize_opgg_kiwi(data, request);
    }
    if !data.is_object() || !data.get("summary").is_some_and(Value::is_object) {
        return Err("OPGG_SCHEMA: OP.GG 英雄响应缺少 summary".to_owned());
    }
    let summary = data.get("summary").unwrap_or(data);
    let position_stats = summary.get("positions").and_then(Value::as_array).and_then(|positions| positions.iter().find(|position| position.get("name").and_then(Value::as_str).is_some_and(|name| name.eq_ignore_ascii_case(&request.position)))).and_then(|position| position.get("stats"));
    if request.mode == "ranked" && summary.get("positions").is_some_and(Value::is_array) && position_stats.is_none() {
        return Err("OPGG_POSITION_NO_SAMPLE: 当前位置暂无足够样本".to_owned());
    }
    let stats = position_stats.or_else(|| summary.get("average_stats")).unwrap_or(summary);
    let statistic = opgg_statistic(stats);
    let tier_data = stats.get("tier_data").unwrap_or(stats);
    let tier = opgg_i64(tier_data, &["tier", "tierRank", "tier_rank"]);
    let tier_rank = opgg_i64(tier_data, &["tier_rank", "tierRank", "rank"]);
    let champion_id = opgg_i64(summary, &["id", "champion_id", "championId"]).unwrap_or(request.champion_id);
    if champion_id != request.champion_id {
        return Err("OPGG_SCHEMA: OP.GG 返回了其他英雄的数据".to_owned());
    }
    let synergies = data.get("synergies").and_then(Value::as_array).map_or(&[] as &[Value], |values| values.as_slice()).iter().filter_map(|value| Some(OpggSynergyDto {
        statistic: opgg_statistic(value),
        champion_id: opgg_i64(value, &["champion_id", "championId", "id"])? ,
    })).collect();
    Ok(OpggChampionAssistantDto {
        meta: OpggMetaDto {
            source: "op.gg",
            fetched_at: unix_millis(),
            freshness: "live".to_owned(),
            version: version.to_owned(),
            region: request.region.clone(),
            mode: request.mode.clone(),
            position: request.position.clone(),
            tier: request.tier.clone(),
        },
        champion: OpggChampionDto {
            id: champion_id,
            tier,
            tier_rank,
            win_rate: statistic.win_rate,
            pick_rate: statistic.pick_rate,
            ban_rate: opgg_rate(stats, &["ban_rate", "banRate"]),
            sample_size: (statistic.play > 0).then_some(statistic.play),
            average_place: opgg_f64(stats, &["total_place"]).filter(|_| statistic.play > 0).map(|total| total / statistic.play as f64),
            first_place_rate: opgg_f64(stats, &["first_place"]).filter(|_| statistic.play > 0).map(|first| first / statistic.play as f64),
        },
        matchups: normalize_matchups(data, request),
        runes: normalize_runes(data),
        spells: normalize_spells(data),
        skills: normalize_skills(data),
        items: OpggItemsDto {
            starter: normalize_items(data, "starter_items"),
            boots: normalize_items(data, "boots"),
            core: normalize_items(data, "core_items"),
            last: normalize_items(data, "last_items"),
            prismatic: normalize_items(data, "prism_items"),
        },
        synergies,
        augments: normalize_opgg_augments(data),
        kiwi_augments: Vec::new(),
    })
}

fn validate_opgg_request(request: &OpggChampionAssistantRequest) -> Result<(), String> {
    if request.champion_id <= 0 {
        return Err("OP.GG championId 必须是正整数".to_owned());
    }
    if !matches!(request.mode.as_str(), "ranked" | "aram" | "arena" | "nexus_blitz" | "urf" | "hextech_aram") {
        return Err("不支持的 OP.GG 游戏模式".to_owned());
    }
    if request.mode == "ranked" && !matches!(request.position.as_str(), "top" | "jungle" | "mid" | "adc" | "support") {
        return Err("经典模式需要明确的 OP.GG 分路".to_owned());
    }
    if request.mode != "ranked" && request.position != "none" {
        return Err("特殊模式的 OP.GG 分路必须为 none".to_owned());
    }
    if !matches!(
        request.region.as_str(),
        "global" | "kr" | "na" | "euw" | "eune" | "br" | "jp" | "lan" | "las" | "oce" | "tr" | "ru" | "ph" | "sg" | "th" | "tw" | "vn"
    ) {
        return Err("不支持的 OP.GG 数据地区".to_owned());
    }
    if !matches!(request.tier.as_str(), "all" | "emerald_plus" | "platinum_plus" | "diamond_plus") {
        return Err("不支持的 OP.GG 统计段位".to_owned());
    }
    if let Some(version) = request.version.as_deref() {
        if version.is_empty() || !version.chars().all(|character| character.is_ascii_alphanumeric() || matches!(character, '.' | '-' | '_')) {
            return Err("不支持的 OP.GG 游戏版本".to_owned());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_opgg_champion_assistant(request: OpggChampionAssistantRequest) -> Result<OpggChampionAssistantDto, BridgeError> {
    validate_opgg_request(&request).map_err(BridgeError::LeagueClientRequest)?;
    let provider = opgg_provider();
    let version = match request.version.as_deref().map(str::trim).filter(|version| !version.is_empty()) {
        Some(version) => version.to_owned(),
        None if request.mode == "hextech_aram" => "source-unversioned".to_owned(),
        None => match provider.get_versions(&request.region, &request.mode).await {
            Ok(versions) => match versions.into_iter().next() {
                Some(version) => version,
                None => provider
                    .cached_version_for_request(&request)
                    .await
                    .ok_or_else(|| BridgeError::LeagueClientRequest("OP.GG 没有可用游戏版本".to_owned()))?,
            },
            Err(error) => provider
                .cached_version_for_request(&request)
                .await
                .ok_or(BridgeError::LeagueClientRequest(error))?,
        },
    };
    provider.load(request, version).await.map_err(BridgeError::LeagueClientRequest)
}

include!("opgg_arena.rs");
include!("opgg_metadata.rs");
include!("opgg_item_sets.rs");

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyOpggRuneRequest {
    pub champion_id: i64,
    pub primary_style_id: i64,
    pub selected_perk_ids: Vec<i64>,
    pub sub_style_id: i64,
    pub page_name: String,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyOpggSummonerSpellsRequest {
    pub champion_id: Option<i64>,
    pub spell_ids: Vec<i64>,
    pub flash_position: String,
}

async fn ensure_champ_select_phase(client: &Client, connection: &LcuConnection) -> Result<(), BridgeError> {
    let phase = tournament_lcu_get(client, connection, "/lol-gameflow/v1/gameflow-phase").await?;
    if phase.as_str().is_some_and(|value| value.eq_ignore_ascii_case("champselect")) {
        Ok(())
    } else {
        Err(BridgeError::LeagueClientRequest("当前不在英雄选择阶段".to_owned()))
    }
}

async fn opgg_lcu_put(client: &Client, connection: &LcuConnection, path: &str, body: &Value) -> Result<Value, BridgeError> {
    tournament_lcu_request(reqwest::Method::PUT, client, connection, path, Some(body)).await
}

#[tauri::command]
pub async fn apply_opgg_runes(request: ApplyOpggRuneRequest) -> Result<(), BridgeError> {
    if request.champion_id <= 0 || request.primary_style_id <= 0 || request.sub_style_id <= 0 || request.selected_perk_ids.len() < 6 {
        return Err(BridgeError::LeagueClientRequest("OP.GG 符文数据不完整".to_owned()));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    ensure_opgg_selected_champion(&client, &connection, request.champion_id).await?;
    let pages = tournament_lcu_get(&client, &connection, "/lol-perks/v1/pages").await?;
    let existing = pages.as_array().and_then(|items| items.iter().find(|page| page.get("name").and_then(Value::as_str) == Some(request.page_name.as_str())));
    let page_id = if let Some(page_id) = existing.and_then(|page| page.get("id").and_then(Value::as_i64)) {
        page_id
    } else {
        let inventory = tournament_lcu_get(&client, &connection, "/lol-perks/v1/inventory").await?;
        if inventory.get("canAddCustomPage").and_then(Value::as_bool) != Some(true) {
            return Err(BridgeError::LeagueClientRequest("客户端没有可用的自定义符文页".to_owned()));
        }
        tournament_lcu_post(&client, &connection, "/lol-perks/v1/pages", &serde_json::json!({
            "name": request.page_name,
            "isEditable": true,
            "primaryStyleId": request.primary_style_id,
        })).await?.get("id").and_then(Value::as_i64).ok_or_else(|| BridgeError::LeagueClientRequest("客户端未返回新符文页 ID".to_owned()))?
    };
    opgg_lcu_put(&client, &connection, &format!("/lol-perks/v1/pages/{page_id}"), &serde_json::json!({
        "id": page_id,
        "isEditable": true,
        "isRecommendationOverride": false,
        "isTemporary": false,
        "name": request.page_name,
        "primaryStyleId": request.primary_style_id,
        "selectedPerkIds": request.selected_perk_ids,
        "subStyleId": request.sub_style_id,
    })).await?;
    opgg_lcu_put(&client, &connection, "/lol-perks/v1/currentpage", &serde_json::json!({ "id": page_id })).await?;
    Ok(())
}

fn is_flash_spell(id: i64) -> bool {
    matches!(id, 4 | 2202 | 2203)
}

#[tauri::command]
pub async fn apply_opgg_summoner_spells(request: ApplyOpggSummonerSpellsRequest) -> Result<(), BridgeError> {
    if request.spell_ids.len() != 2 || !matches!(request.flash_position.as_str(), "auto" | "d" | "f") {
        return Err(BridgeError::LeagueClientRequest("OP.GG 召唤师技能数据不完整".to_owned()));
    }
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    ensure_champ_select_phase(&client, &connection).await?;
    if let Some(champion_id) = request.champion_id {
        ensure_opgg_selected_champion(&client, &connection, champion_id).await?;
    }
    let current = tournament_lcu_get(&client, &connection, "/lol-champ-select/v1/session/my-selection").await?;
    let current_ids = [
        current.get("spell1Id").and_then(Value::as_i64),
        current.get("spell2Id").and_then(Value::as_i64),
    ];
    let mut spell1 = request.spell_ids[0];
    let mut spell2 = request.spell_ids[1];
    let should_swap = match request.flash_position.as_str() {
        "d" => is_flash_spell(spell2),
        "f" => is_flash_spell(spell1),
        _ => (current_ids[0].is_some_and(is_flash_spell) && is_flash_spell(spell2))
            || (current_ids[1].is_some_and(is_flash_spell) && is_flash_spell(spell1)),
    };
    if should_swap {
        std::mem::swap(&mut spell1, &mut spell2);
    }
    opgg_lcu_put(&client, &connection, "/lol-champ-select/v1/session/my-selection", &serde_json::json!({
        "spell1Id": spell1,
        "spell2Id": spell2,
    })).await?;
    Ok(())
}
