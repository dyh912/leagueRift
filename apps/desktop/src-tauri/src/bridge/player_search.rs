use super::*;
use tauri::ipc::Channel;
use tokio::sync::oneshot;

#[path = "player_search/riot_client.rs"]
mod riot_client;
use riot_client::{RiotClient, read_lookup};

#[path = "player_search/query.rs"]
mod query;
use query::{SearchQuery, is_player_search_puuid, parse_player_search_query};

#[path = "player_search/friends.rs"]
pub(crate) mod friends;

const SEARCH_BATCH_SIZE: usize = 16;

#[derive(Default)]
pub struct PlayerSearchState(Mutex<SearchRequests>);

#[derive(Default)]
struct SearchRequests {
    active: HashMap<String, oneshot::Sender<()>>,
    cancelled: HashMap<String, Instant>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSearchResponse {
    results: Vec<FriendRankingEntry>,
    notice: Option<&'static str>,
}

fn search_error(message: impl Into<String>) -> BridgeError {
    BridgeError::LeagueClientRequest(message.into())
}

struct SearchSources<'a> {
    client: &'a Client,
    league: &'a LcuConnection,
    riot: Option<RiotClient>,
    current_platform: Option<String>,
}

impl SearchSources<'_> {
    async fn lcu_summoner(&self, path: &str) -> Result<Option<LcuSummoner>, BridgeError> {
        let request = self
            .client
            .get(format!(
                "{}://127.0.0.1:{}{path}",
                self.league.protocol, self.league.port
            ))
            .basic_auth("riot", Some(&self.league.token));
        read_lookup(request).await
    }

    async fn lcu_name_fallback(
        &self,
        query: &SearchQuery,
    ) -> Result<Option<LcuSummoner>, BridgeError> {
        let path = format!(
            "/lol-summoner/v1/summoners?name={}",
            encode_query_component(&query.text())
        );
        Ok(self.lcu_summoner(&path).await?.filter(|summoner| {
            is_player_search_puuid(&summoner.puuid)
                && match query {
                    SearchQuery::Name(name) => {
                        normalized_summoner_name(summoner).to_lowercase() == name.to_lowercase()
                    }
                    _ => query.matches_id(
                        &normalized_summoner_name(summoner),
                        summoner.tag_line.as_deref(),
                    ),
                }
        }))
    }

    async fn lcu_candidate(
        &self,
        query: &SearchQuery,
        platform: Option<&str>,
        puuid: String,
    ) -> Result<Option<FriendRankingEntry>, BridgeError> {
        let path = format!("/lol-summoner/v2/summoners/puuid/{puuid}");
        Ok(self
            .lcu_summoner(&path)
            .await?
            .filter(|summoner| {
                summoner.puuid.eq_ignore_ascii_case(&puuid)
                    && query.matches_id(
                        &normalized_summoner_name(summoner),
                        summoner.tag_line.as_deref(),
                    )
            })
            .map(|summoner| lcu_search_entry(summoner, platform)))
    }

    async fn candidates(&self, query: &SearchQuery) -> Result<Vec<String>, BridgeError> {
        if let SearchQuery::Puuid(puuid) = query {
            return Ok(vec![puuid.clone()]);
        }
        let riot = self
            .riot
            .as_ref()
            .ok_or_else(|| search_error("Riot Client 玩家别名接口未就绪"))?;
        let (name, tag) = match query {
            SearchQuery::Exact(name, tag) => (name, Some(tag.as_str())),
            SearchQuery::Name(name) => (name, None),
            SearchQuery::Puuid(_) => unreachable!(),
        };
        let mut seen = HashSet::new();
        Ok(riot
            .aliases(self.client, name, tag)
            .await?
            .into_iter()
            .filter(|puuid| is_player_search_puuid(puuid))
            .map(|puuid| puuid.to_ascii_lowercase())
            .filter(|puuid| seen.insert(puuid.clone()))
            .collect())
    }

    async fn batch(
        &self,
        query: &SearchQuery,
        platform: Option<&str>,
        puuids: &[String],
    ) -> (Vec<FriendRankingEntry>, bool) {
        if platform == self.current_platform.as_deref() {
            let mut matches = Vec::new();
            let mut incomplete = false;
            for group in puuids.chunks(6) {
                let requests = group
                    .iter()
                    .map(|puuid| self.lcu_candidate(query, platform, puuid.clone()))
                    .collect::<Vec<_>>();
                for outcome in futures_util::future::join_all(requests).await {
                    match outcome {
                        Ok(Some(result)) => matches.push(result),
                        Ok(None) => {}
                        Err(_) => incomplete = true,
                    }
                }
            }
            return (matches, incomplete);
        }
        let Some(platform) = platform else {
            return (Vec::new(), true);
        };
        let refs = puuids.iter().map(String::as_str).collect::<Vec<_>>();
        let Ok(payload) = fetch_sgp_summoner_batch(self.client, self.league, &refs, platform).await
        else {
            return (Vec::new(), true);
        };
        let profiles = puuids
            .iter()
            .filter_map(|puuid| {
                find_sgp_summoner_profile(&payload, puuid).map(|profile| (puuid, profile))
            })
            .collect::<Vec<_>>();
        let missing = profiles
            .iter()
            .filter(|(_, profile)| {
                profile.game_name.as_deref().is_none_or(str::is_empty)
                    || profile.tag_line.as_deref().is_none_or(str::is_empty)
            })
            .map(|(puuid, _)| puuid.as_str())
            .collect::<Vec<_>>();
        let names = if missing.is_empty() {
            HashMap::new()
        } else if let Some(riot) = &self.riot {
            riot.names(self.client, &missing).await.unwrap_or_default()
        } else {
            HashMap::new()
        };
        let mut incomplete = false;
        let results = profiles
            .into_iter()
            .filter_map(|(puuid, profile)| {
                let name = names.get(puuid);
                let has_native_id = profile
                    .game_name
                    .as_deref()
                    .is_some_and(|name| !name.is_empty())
                    && profile
                        .tag_line
                        .as_deref()
                        .is_some_and(|tag| !tag.is_empty());
                let (game_name, tag_line) = match (has_native_id, name) {
                    (false, Some(id)) => (id.game_name.clone(), Some(id.tag_line.clone())),
                    _ => (profile.game_name.unwrap_or_default(), profile.tag_line),
                };
                if !matches!(query, SearchQuery::Puuid(_))
                    && (game_name.is_empty()
                        || matches!(query, SearchQuery::Exact(..))
                            && tag_line.as_deref().is_none_or(str::is_empty))
                {
                    incomplete = true;
                    return None;
                }
                if !query.matches_id(&game_name, tag_line.as_deref()) {
                    return None;
                }
                Some(search_entry(
                    puuid.clone(),
                    if game_name.is_empty() {
                        puuid.clone()
                    } else {
                        game_name
                    },
                    tag_line,
                    profile.profile_icon_id,
                    profile
                        .summoner_level
                        .and_then(|level| u32::try_from(level).ok()),
                    Some(platform),
                    profile.privacy,
                    "sgp",
                ))
            })
            .collect();
        (results, incomplete)
    }
}

fn lcu_search_entry(profile: LcuSummoner, platform: Option<&str>) -> FriendRankingEntry {
    let name = normalized_summoner_name(&profile);
    search_entry(
        profile.puuid,
        name,
        profile.tag_line,
        profile.profile_icon_id.map(i64::from),
        profile.summoner_level,
        platform,
        normalize_career_privacy(profile.privacy.as_deref()),
        "lcu",
    )
}

#[allow(clippy::too_many_arguments)]
fn search_entry(
    id: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    summoner_level: Option<u32>,
    platform: Option<&str>,
    privacy: CareerPrivacy,
    source: &'static str,
) -> FriendRankingEntry {
    FriendRankingEntry {
        id,
        game_name,
        tag_line,
        profile_icon_id,
        summoner_level,
        region: platform.map(platform_display_name),
        platform_id: platform.map(str::to_owned),
        availability: String::new(),
        game_status: "搜索结果".to_owned(),
        is_current_user: false,
        privacy,
        privacy_source: Some(source),
        ranked: Vec::new(),
        ranked_status: None,
        match_history_available: None,
        assets: None,
        champion_mastery: None,
        hero_ranking_candidates: None,
        hero_ranking: None,
    }
}

pub(super) async fn run_search(
    state: &WeGameSessionState,
    query: &str,
    region: Option<&str>,
    fallback_regions: bool,
    progress: impl Fn(&[FriendRankingEntry], usize, usize),
) -> Result<PlayerSearchResponse, BridgeError> {
    let query = parse_player_search_query(query)?;
    let connection = find_lcu_connection();
    let is_current = matches!(
        region,
        None | Some("" | "current" | "当前大区" | "艾欧尼亚（当前）")
    );
    let explicit_platform = if is_current {
        None
    } else {
        region.map(explicit_search_platform).transpose()?
    };
    let current_platform = connection.as_ref().and_then(current_connection_platform);
    let platform = explicit_platform.as_deref().or(current_platform.as_deref());
    let mut results = Vec::new();
    let mut incomplete = false;
    if let Some(league) = connection.as_ref() {
        if explicit_platform.is_some() && current_platform.is_none() {
            return Err(search_error("跨区搜索需要已连接的国服客户端"));
        }
        let client = lcu_client()?;
        let sources = SearchSources {
            client: &client,
            league,
            riot: RiotClient::for_league(league),
            current_platform: current_platform.clone(),
        };
        match sources.candidates(&query).await {
            Ok(puuids) => {
                let total = puuids.len();
                let mut completed = 0;
                for batch in puuids.chunks(SEARCH_BATCH_SIZE) {
                    let (mut entries, failed) = sources.batch(&query, platform, batch).await;
                    incomplete |= failed;
                    completed += batch.len();
                    progress(&entries, completed, total);
                    results.append(&mut entries);
                }
                if results.is_empty()
                    && !incomplete
                    && fallback_regions
                    && matches!(query, SearchQuery::Exact(..))
                    && current_platform.is_some()
                    && !puuids.is_empty()
                {
                    let alternates = TENCENT_SEARCH_REGIONS[..7]
                        .iter()
                        .map(|(platform, _)| *platform)
                        .filter(|candidate| Some(*candidate) != platform)
                        .collect::<Vec<_>>();
                    for (index, alternate) in alternates.iter().enumerate() {
                        let mut region_results = Vec::new();
                        for batch in puuids.chunks(SEARCH_BATCH_SIZE) {
                            let (mut entries, failed) =
                                sources.batch(&query, Some(alternate), batch).await;
                            incomplete |= failed;
                            region_results.append(&mut entries);
                        }
                        progress(&region_results, index + 1, alternates.len());
                        results.append(&mut region_results);
                    }
                }
            }
            Err(_) => {
                incomplete = true;
                if platform == current_platform.as_deref() {
                    if let Ok(Some(profile)) = sources.lcu_name_fallback(&query).await {
                        results.push(lcu_search_entry(profile, platform));
                    }
                }
            }
        }
    }
    if results.is_empty() && !matches!(query, SearchQuery::Puuid(_)) {
        if let Ok(Some(profile)) = search_wegame_profile(state, &query.text(), platform).await {
            results.push(friend_entry_from_wegame_profile(profile));
        }
    }
    if results.is_empty() {
        if connection.is_none() {
            return Err(BridgeError::LeagueClientUnavailable);
        }
        if incomplete {
            return Err(search_error(
                "部分玩家来源暂不可用，请检查本机客户端连接后重试",
            ));
        }
    }
    let notice = incomplete.then_some("部分资料来源暂不可用，已显示可核实的结果。");
    Ok(PlayerSearchResponse { results, notice })
}

#[tauri::command]
pub async fn search_player_profiles(
    state: tauri::State<'_, WeGameSessionState>,
    searches: tauri::State<'_, PlayerSearchState>,
    request_id: String,
    query: String,
    platform_id: Option<String>,
    progress: Channel<Value>,
) -> Result<PlayerSearchResponse, BridgeError> {
    if !is_player_search_puuid(&request_id) {
        return Err(search_error("无效的搜索请求"));
    }
    let (cancel, cancelled) = oneshot::channel();
    {
        let mut requests = searches
            .0
            .lock()
            .map_err(|_| search_error("搜索状态不可用"))?;
        if requests.cancelled.remove(&request_id).is_some() {
            return Err(search_error("搜索已取消"));
        }
        if requests.active.contains_key(&request_id) {
            return Err(search_error("搜索请求已开始"));
        }
        requests.active.insert(request_id.clone(), cancel);
    }
    let search = run_search(
        &state,
        &query,
        platform_id.as_deref(),
        true,
        |results, completed, total| {
            let _ = progress.send(
                serde_json::json!({ "results": results, "completed": completed, "total": total }),
            );
        },
    );
    let result = tokio::select! {
        _ = cancelled => Err(search_error("搜索已取消")),
        result = tokio::time::timeout(Duration::from_secs(45), search) => {
            result.unwrap_or_else(|_| Err(search_error("搜索超时，请重试或输入完整 Riot ID")))
        }
    };
    if let Ok(mut requests) = searches.0.lock() {
        requests.active.remove(&request_id);
    }
    result
}

#[tauri::command]
pub fn cancel_player_search(searches: tauri::State<'_, PlayerSearchState>, request_id: String) {
    if !is_player_search_puuid(&request_id) {
        return;
    }
    if let Ok(mut requests) = searches.0.lock() {
        if let Some(cancel) = requests.active.remove(&request_id) {
            let _ = cancel.send(());
        } else {
            requests
                .cancelled
                .retain(|_, time| time.elapsed() < Duration::from_secs(10));
            if requests.cancelled.len() < 128 {
                requests.cancelled.insert(request_id, Instant::now());
            }
        }
    }
}

pub(super) async fn first_profile(
    state: &WeGameSessionState,
    query: &str,
    region: Option<&str>,
) -> Result<FriendRankingEntry, BridgeError> {
    let mut response = run_search(state, query, region, false, |_, _, _| {}).await?;
    if response.results.is_empty() {
        return Err(search_error("没有找到匹配的召唤师"));
    }
    let mut profile = response.results.remove(0);
    if profile.match_history_available != Some(false) {
        if let Some(connection) = find_lcu_connection() {
            let client = lcu_client()?;
            if let Ok(ranked) =
                get_player_ranked(profile.id.clone(), profile.platform_id.clone()).await
            {
                profile.ranked = ranked;
                profile.ranked_status = Some("success");
            }
            if profile.privacy_source == Some("lcu") {
                let path = format!("/lol-summoner/v2/summoners/puuid/{}", profile.id);
                if let Ok(summoner) = lcu_get::<LcuSummoner>(&client, &connection, &path).await {
                    if summoner.puuid.eq_ignore_ascii_case(&profile.id) {
                        (profile.assets, profile.champion_mastery) = fetch_player_collections(
                            &client,
                            &connection,
                            summoner.summoner_id,
                            &profile.id,
                            false,
                        )
                        .await;
                    }
                }
            }
        }
    }
    Ok(profile)
}
