use crate::encounter_history::{
    EncounterBackfillResult, EncounterDatabase, EncounterGameInput, EncounterGameflowInput,
    EncounterPage, EncounterParticipantInput, EncounterSummary, EncounterSyncResult,
    EncounteredPlayerRecord,
};
use base64::Engine;
use chrono::{SecondsFormat, Utc};
use futures_util::{FutureExt, SinkExt, StreamExt, stream};
use reqwest::Client;
use serde::Deserialize;
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    env,
    ffi::{OsString, c_void},
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use tauri::{AppHandle, Emitter};
use thiserror::Error;

const MATCH_HISTORY_MAX_PAGE_SIZE: usize = 200;
const CURRENT_GAME_DEFAULT_MATCH_COUNT: usize = 50;
const CURRENT_GAME_MIN_MATCH_COUNT: usize = 20;
const CURRENT_GAME_FAST_SUMMARY_MIN_MATCH_COUNT: usize = 5;
const CURRENT_GAME_MAX_MATCH_COUNT: usize = 200;
const CURRENT_GAME_HISTORY_CONCURRENCY: usize = 4;
const CURRENT_GAME_SUMMARY_CONCURRENCY: usize = 5;
const CLIENT_CMD_DEFAULT_POLL_INTERVAL_MS: u64 = 2_000;
const CLIENT_CMD_LONG_POLL_INTERVAL_MS: u64 = 60_000;
const AUTO_CONNECT_LCU: bool = true;
const CLIENT_INSTALLATION_CACHE_TTL: Duration = Duration::from_secs(30);
const PLAYER_ASSET_CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const PLAYER_ASSET_CHAMPIONS_ID: i64 = 505001;
const PLAYER_ASSET_CHAMPION_SKINS_ID: i64 = 510001;
const PLAYER_ASSET_CHROMA_SKINS_ID: i64 = 510011;
const PLAYER_ASSET_WARD_SKINS_ID: i64 = 504003;
const PLAYER_ASSET_SUMMONER_ICONS_ID: i64 = 504002;
const PLAYER_ASSET_EMOTES_ID: i64 = 504004;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeCapabilities {
    platform: &'static str,
    can_launch_tcls: bool,
    can_launch_we_game: bool,
    can_launch_riot_client: bool,
    can_read_league_client: bool,
    can_collect_snapshots: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameClientState {
    phase: &'static str,
    connection_status: &'static str,
    region: Option<String>,
    account_name: Option<String>,
    auto_connect: bool,
    poll_interval_ms: u64,
    active_client_pid: Option<u32>,
    installations: Vec<ClientInstallation>,
    connectable_clients: Vec<ConnectableLeagueClient>,
    updated_at: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientInstallation {
    kind: &'static str,
    name: &'static str,
    path: Option<String>,
    available: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectableLeagueClient {
    pid: u32,
    region: Option<String>,
    rso_platform_id: Option<String>,
    game_name: Option<String>,
    tag_line: Option<String>,
    profile_icon_id: Option<u32>,
    summoner_level: Option<u32>,
    detected_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectedAccount {
    account: CollectedIdentity,
    ranked: Vec<RankedEntry>,
    collected_at: String,
    source: &'static str,
    collector_version: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectedIdentity {
    puuid: String,
    region: String,
    sgp_server_id: Option<String>,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<u32>,
    summoner_level: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankedEntry {
    queue: String,
    tier: String,
    division: String,
    league_points: i32,
    wins: i32,
    losses: i32,
    source: &'static str,
    previous_season_end_tier: Option<String>,
    previous_season_end_division: Option<String>,
    previous_season_end_league_points: Option<i32>,
    previous_season_highest_tier: Option<String>,
    previous_season_highest_division: Option<String>,
    previous_season_highest_league_points: Option<i32>,
    highest_tier: Option<String>,
    highest_division: Option<String>,
    highest_league_points: Option<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RankHistorySnapshot {
    platform_id: String,
    puuid: String,
    ranked: Vec<RankedEntry>,
    historical: Vec<HistoricalRankEntry>,
    history_error: Option<&'static str>,
    collected_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeagueSnapshot {
    phase: &'static str,
    account: CollectedIdentity,
    ranked: Vec<RankedEntry>,
    matches: Vec<RecentMatch>,
    friends: Vec<LeagueFriend>,
    champions: Vec<ChampionMetadata>,
    items: Vec<Value>,
    perks: Vec<PerkMetadata>,
    spells: Vec<Value>,
    augments: Vec<Value>,
    assets: AccountAssets,
    champion_mastery: Option<ChampionMasterySummary>,
    collected_at: String,
}

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountAssets {
    champions: Option<usize>,
    skins: Option<usize>,
    chromas: Option<usize>,
    ward_skins: Option<usize>,
    profile_icons: Option<usize>,
    emotes: Option<usize>,
}

/// 来自 SGP Challenges 的公开玩家收藏数据；缺失的挑战项保持
/// null，绝不会被误认为本地账号的收藏数据。
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAssetSummary {
    puuid: String,
    champions: Option<usize>,
    champion_skins: Option<usize>,
    chroma_skins: Option<usize>,
    ward_skins: Option<usize>,
    summoner_icons: Option<usize>,
    emotes: Option<usize>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAssetSummaryResult {
    assets: PlayerAssetSummary,
    status: &'static str,
    error_code: Option<&'static str>,
    sgp_server_id: String,
    fetched_at: Option<String>,
}

#[derive(Clone)]
struct CachedPlayerAssetSummary {
    result: PlayerAssetSummaryResult,
    cached_at: Instant,
}

impl AccountAssets {
    fn has_any(&self) -> bool {
        self.champions.is_some()
            || self.skins.is_some()
            || self.chromas.is_some()
            || self.ward_skins.is_some()
            || self.profile_icons.is_some()
            || self.emotes.is_some()
    }

    fn into_option(self) -> Option<Self> {
        self.has_any().then_some(self)
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionMasterySummary {
    score: Option<i64>,
    top_champions: Vec<ChampionMasteryEntry>,
}

impl ChampionMasterySummary {
    fn has_any(&self) -> bool {
        self.score.is_some() || !self.top_champions.is_empty()
    }

    fn into_option(self) -> Option<Self> {
        self.has_any().then_some(self)
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionMasteryEntry {
    #[serde(default)]
    champion_id: i64,
    #[serde(default)]
    champion_level: i64,
    #[serde(default)]
    champion_points: i64,
    #[serde(default)]
    champion_points_since_last_level: Option<i64>,
    #[serde(default)]
    champion_points_until_next_level: Option<i64>,
    #[serde(default)]
    champion_season_milestone: Option<i64>,
    #[serde(default)]
    highest_grade: Option<String>,
    #[serde(default)]
    milestone_grades: Option<Vec<String>>,
    #[serde(default)]
    last_play_time: Option<Value>,
    #[serde(default)]
    tokens_earned: Option<i64>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChampionMetadata {
    id: i64,
    name: String,
    alias: String,
    #[serde(flatten)]
    extra: HashMap<String, Value>,
}

/// 仅汇总同一历史对局的队友数据，缺失的总量保留为空。
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HistoricalTeamTotals {
    size: usize,
    kills: Option<i64>,
    damage: Option<i64>,
    damage_taken: Option<i64>,
    gold: Option<i64>,
    vision: Option<i64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentMatch {
    game_id: String,
    history_source: &'static str,
    queue_id: i64,
    queue_name: Option<String>,
    queue_description: Option<String>,
    queue_category: Option<&'static str>,
    queue_ranked: Option<bool>,
    queue_source: Option<&'static str>,
    game_type_config_id: Option<i64>,
    map_id: i64,
    game_mode: String,
    is_two_team: bool,
    is_cherry_subteam: bool,
    game_mode_mutators: Option<Vec<String>>,
    game_type: String,
    team_position: String,
    champion_id: i64,
    player_subteam_id: Option<i64>,
    subteam_placement: Option<i64>,
    team_identifier: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    win_result: Option<&'static str>,
    win: bool,
    kills: i64,
    deaths: i64,
    assists: i64,
    item_ids: Vec<i64>,
    item_slots: Vec<MatchItemSlot>,
    role_bound_item: i64,
    creep_score: i64,
    damage_to_champions: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    damage_taken: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    healing: Option<i64>,
    gold_earned: i64,
    vision_score: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    solo_kills: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    enemy_missing_pings: Option<i64>,
    spell_ids: Vec<i64>,
    perk_ids: Vec<i64>,
    augment_ids: Vec<i64>,
    primary_style_id: i64,
    sub_style_id: i64,
    kill_participation: i64,
    damage_share: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    historical_team: Option<HistoricalTeamTotals>,
    #[serde(skip_serializing_if = "Option::is_none")]
    highlight_tags: Option<Vec<MatchHighlightTag>>,
    ally_champion_ids: Vec<i64>,
    enemy_champion_ids: Vec<i64>,
    ally_roster: Vec<MatchRosterPlayer>,
    enemy_roster: Vec<MatchRosterPlayer>,
    arena_teams: Vec<MatchRosterTeam>,
    duration_seconds: i64,
    started_at: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchHighlightTag {
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    count: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    value: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rate: Option<f64>,
    priority: f64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchItemSlot {
    item_id: i64,
    slot_index: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueMetadata {
    queue_id: i64,
    name: Option<String>,
    description: Option<String>,
    short_name: Option<String>,
    map_id: Option<i64>,
    game_mode: Option<String>,
    game_type: Option<String>,
    game_type_config_id: Option<i64>,
    map_icon_uri: Option<String>,
    is_enabled: Option<bool>,
    is_visible: Option<bool>,
    is_custom: Option<bool>,
    is_limited_time_queue: Option<bool>,
    queue_availability: Option<String>,
    game_select_priority: Option<i64>,
    game_select_category: Option<String>,
    game_select_mode_group: Option<String>,
    category: Option<&'static str>,
    ranked: Option<bool>,
    source: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchRosterPlayer {
    platform_id: Option<String>,
    region: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    participant_id: Option<i64>,
    champion_id: i64,
    puuid: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    team_position: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    team_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    player_subteam_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    subteam_placement: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    team_identifier: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchRosterTeam {
    team_identifier: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    team_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    player_subteam_id: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    subteam_placement: Option<i64>,
    players: Vec<MatchRosterPlayer>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchHistoryPage {
    matches: Vec<RecentMatch>,
    beg_index: usize,
    end_index: usize,
    has_more: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchDetail {
    game_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    platform_id: Option<String>,
    game_source: &'static str,
    timeline_source: &'static str,
    game: Value,
    timeline: Value,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchCoreDetail {
    game_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    platform_id: Option<String>,
    game_source: &'static str,
    game: Value,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameDataRegistry {
    map_assets: std::collections::HashMap<String, String>,
    version: Option<String>,
    locale: Option<String>,
    collection_locales: std::collections::HashMap<String, String>,
    entry_metadata: std::collections::HashMap<String, std::collections::HashMap<i64, Value>>,
    champions: Vec<ChampionMetadata>,
    items: Vec<Value>,
    perks: Vec<PerkMetadata>,
    perk_styles: Vec<Value>,
    summoner_spells: Vec<Value>,
    augments: Vec<Value>,
    queues: Vec<Value>,
    maps: Vec<Value>,
    game_mode_mutators: Vec<Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchTimelineDetail {
    game_id: String,
    timeline_source: &'static str,
    timeline: Value,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchDetailRequest {
    pub game_id: String,
    pub platform_id: Option<String>,
    pub puuid: Option<String>,
    pub expected_source: Option<String>,
    pub game_version: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PerkMetadata {
    id: i64,
    name: String,
    #[serde(default)]
    short_desc: String,
    #[serde(default)]
    long_desc: String,
    #[serde(default)]
    icon_path: String,
    #[serde(flatten)]
    extra: HashMap<String, Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeagueFriend {
    id: String,
    game_name: String,
    availability: String,
    game_status: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendRankings {
    entries: Vec<FriendRankingEntry>,
    updated_at: String,
}

pub use hero_ranking::{HeroRankingResult, get_hero_ranking, get_hero_ranking_diagnostics};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
enum CareerPrivacy {
    Public,
    Private,
    Unknown,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendRankingEntry {
    summoner_level: Option<u32>,
    id: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    region: Option<String>,
    platform_id: Option<String>,
    availability: String,
    game_status: String,
    is_current_user: bool,
    privacy: CareerPrivacy,
    privacy_source: Option<&'static str>,
    ranked: Vec<FriendRankedEntry>,
    ranked_status: Option<&'static str>,
    match_history_available: Option<bool>,
    assets: Option<AccountAssets>,
    champion_mastery: Option<ChampionMasterySummary>,
    hero_ranking_candidates: Option<Vec<i64>>,
    hero_ranking: Option<HeroRankingResult>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendRankedEntry {
    queue: String,
    tier: String,
    division: String,
    league_points: i32,
    wins: i32,
    losses: Option<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGameSnapshot {
    phase: &'static str,
    game_id: Option<String>,
    queue_id: Option<i64>,
    queue_name: Option<String>,
    map_id: Option<i64>,
    map_name: Option<String>,
    game_mode: Option<String>,
    region: Option<String>,
    platform_id: Option<String>,
    local_puuid: String,
    teams: Vec<CurrentGameTeam>,
    premade_groups: Vec<CurrentGamePremadeGroup>,
    collected_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGameTeam {
    id: String,
    name: String,
    side: String,
    players: Vec<CurrentGamePlayer>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGamePlayer {
    platform_id: Option<String>,
    region: Option<String>,
    puuid: String,
    summoner_id: Option<i64>,
    game_name: String,
    tag_line: Option<String>,
    summoner_level: Option<i64>,
    profile_icon_id: Option<i64>,
    champion_id: Option<i64>,
    spell_ids: Vec<i64>,
    perk_ids: Vec<i64>,
    primary_style_id: Option<i64>,
    sub_style_id: Option<i64>,
    position: Option<String>,
    team_id: String,
    participant_id: Option<i64>,
    premade_key: Option<String>,
    premade_group_id: Option<String>,
    is_current_user: bool,
    is_friend: bool,
    privacy: CareerPrivacy,
    stats: Option<CurrentGamePlayerStats>,
    encounter_info: Option<EncounterSummary>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGamePlayerStats {
    games: usize,
    wins: usize,
    losses: usize,
    win_rate: f64,
    average_kda: f64,
    average_kills: f64,
    average_deaths: f64,
    average_assists: f64,
    average_damage: f64,
    average_gold: f64,
    average_cs: f64,
    champions: Vec<CurrentGameChampionUsage>,
    recent: Vec<CurrentGameRecentMatch>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGameChampionUsage {
    champion_id: i64,
    games: usize,
    wins: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGameRecentMatch {
    game_id: String,
    history_source: &'static str,
    champion_id: i64,
    queue_id: i64,
    game_mode: String,
    game_type: String,
    queue_category: Option<&'static str>,
    map_id: i64,
    subteam_placement: Option<i64>,
    team_position: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    win_result: Option<&'static str>,
    win: bool,
    kills: i64,
    deaths: i64,
    assists: i64,
    damage_to_champions: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    damage_taken: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    healing: Option<i64>,
    kill_participation: i64,
    damage_share: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    historical_team: Option<HistoricalTeamTotals>,
    creep_score: i64,
    gold_earned: i64,
    duration_seconds: i64,
    vision_score: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    solo_kills: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    enemy_missing_pings: Option<i64>,
    spell_ids: Vec<i64>,
    perk_ids: Vec<i64>,
    primary_style_id: i64,
    sub_style_id: i64,
    started_at: i64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    teammate_puuids: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    opponent_puuids: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentGamePremadeGroup {
    id: String,
    team_id: String,
    source: &'static str,
    player_puuids: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSummaryRequest {
    puuid: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSummaryResult {
    puuid: String,
    success: bool,
    summary: Option<CurrentGamePlayerStats>,
    error: Option<String>,
}

#[derive(Clone)]
struct FriendProfile {
    id: String,
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    availability: String,
    game_status: String,
    is_current_user: bool,
}

struct SgpSummonerProfile {
    game_name: Option<String>,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    summoner_level: Option<i64>,
    privacy: CareerPrivacy,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSummonerIdentity {
    summoner_level: Option<i64>,
    profile_icon_id: Option<i64>,
    privacy: CareerPrivacy,
    privacy_source: &'static str,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LcuSummoner {
    puuid: String,
    #[serde(default)]
    summoner_id: Option<i64>,
    #[serde(default)]
    game_name: String,
    #[serde(default)]
    tag_line: Option<String>,
    #[serde(default)]
    display_name: String,
    #[serde(default)]
    profile_icon_id: Option<u32>,
    #[serde(default)]
    summoner_level: Option<u32>,
    #[serde(default)]
    privacy: Option<String>,
}

#[derive(Deserialize)]
struct LcuRankedStats {
    #[serde(default)]
    queues: Vec<LcuRankedQueue>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LcuRankedQueue {
    #[serde(default)]
    queue_type: String,
    #[serde(default)]
    tier: String,
    #[serde(default)]
    division: String,
    league_points: Option<i32>,
    wins: Option<i32>,
    losses: Option<i32>,
    #[serde(default)]
    previous_season_end_tier: Option<String>,
    #[serde(default)]
    previous_season_end_division: Option<String>,
    #[serde(default)]
    previous_season_end_league_points: Option<i32>,
    #[serde(default)]
    previous_season_highest_tier: Option<String>,
    #[serde(default)]
    previous_season_highest_division: Option<String>,
    #[serde(default)]
    previous_season_highest_league_points: Option<i32>,
    #[serde(default)]
    highest_tier: Option<String>,
    #[serde(default)]
    highest_division: Option<String>,
    #[serde(default)]
    highest_league_points: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LcuChampionMasteryTopResponse {
    score: Option<i64>,
    #[serde(default)]
    masteries: Vec<ChampionMasteryEntry>,
}

#[derive(Deserialize)]
struct SgpRankedStats {
    #[serde(default)]
    queues: Vec<SgpRankedQueue>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SgpRankedQueue {
    #[serde(default)]
    queue_type: String,
    tier: Option<String>,
    rank: Option<String>,
    league_points: Option<i32>,
    wins: Option<i32>,
    losses: Option<i32>,
    #[serde(default)]
    previous_season_end_tier: Option<String>,
    #[serde(default)]
    previous_season_end_division: Option<String>,
    #[serde(default)]
    previous_season_end_league_points: Option<i32>,
    #[serde(default)]
    previous_season_highest_tier: Option<String>,
    #[serde(default)]
    previous_season_highest_division: Option<String>,
    #[serde(default)]
    previous_season_highest_league_points: Option<i32>,
    #[serde(default)]
    highest_tier: Option<String>,
    #[serde(default)]
    highest_division: Option<String>,
    #[serde(default)]
    highest_league_points: Option<i32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct LcuConnection {
    protocol: String,
    port: u16,
    token: String,
    region: Option<String>,
    rso_platform_id: Option<String>,
}

#[derive(Clone)]
struct DetectedLeagueClient {
    pid: u32,
    connection: LcuConnection,
}

#[derive(Clone)]
struct ClientPreviewCache {
    game_name: Option<String>,
    tag_line: Option<String>,
    profile_icon_id: Option<u32>,
    summoner_level: Option<u32>,
}

#[derive(Clone, Default)]
struct ClientInstallationPaths {
    tcls: Option<PathBuf>,
    wegame: Option<PathBuf>,
    riot_client: Option<PathBuf>,
}

struct CachedClientInstallationPaths {
    detected_at: Instant,
    paths: ClientInstallationPaths,
}

#[derive(Deserialize)]
struct RiotClientInstalls {
    #[serde(default)]
    associated_client: HashMap<String, String>,
    #[serde(default)]
    rc_default: Option<String>,
    #[serde(default)]
    rc_live: Option<String>,
}

static SELECTED_LCU_PID: OnceLock<Mutex<Option<u32>>> = OnceLock::new();
static CLIENT_PREVIEW_CACHE: OnceLock<Mutex<HashMap<u32, ClientPreviewCache>>> = OnceLock::new();
static CLIENT_INSTALLATION_CACHE: OnceLock<Mutex<Option<CachedClientInstallationPaths>>> =
    OnceLock::new();
static CLIENT_INSTALLATION_SCAN_ACTIVE: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);
static PLAYER_ASSET_CACHE: OnceLock<Mutex<HashMap<String, CachedPlayerAssetSummary>>> =
    OnceLock::new();

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct EntitlementsToken {
    access_token: String,
}

#[derive(Debug, Error)]
pub enum BridgeError {
    #[error("TCLS was not found in a known installation directory")]
    TclsNotFound,
    #[error("WeGame was not found in a known installation directory")]
    WeGameNotFound,
    #[error("Riot Client was not found in a known installation directory")]
    RiotClientNotFound,
    #[error("Windows could not start the client launcher: {0}")]
    LaunchFailed(String),
    #[error("League Client is not running or its local connection is not ready")]
    LeagueClientUnavailable,
    #[error("League Client request failed: {0}")]
    LeagueClientRequest(String),
}

include!("bridge/lcu_events.rs");

impl Serialize for BridgeError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

// 各业务域实现保留在当前模块作用域内，使 Tauri 命令可见性与
// 私有 LCU/SGP 辅助函数保持不变，同时源码按职责分文件维护。
include!("bridge/commands.rs");
mod request_metrics;
pub use request_metrics::get_request_diagnostics;
use request_metrics::{record_lcu, record_sgp, record_sgp_cache_hit};
include!("bridge/replays.rs");
include!("bridge/account_assets.rs");
include!("bridge/matches.rs");
include!("bridge/profiles.rs");
pub(crate) mod player_search;
include!("bridge/player_assets.rs");
include!("bridge/player_platform.rs");
include!("bridge/rank_history.rs");
#[path = "bridge/hero_ranking/mod.rs"]
pub mod hero_ranking;
include!("bridge/wegame_headers.rs");
include!("bridge/wegame_rankings.rs");
include!("bridge/wegame_session.rs");
include!("bridge/sgp.rs");
include!("bridge/sgp_match_core.rs");
include!("bridge/match_identity.rs");
include!("bridge/remote_game.rs");
mod ongoing_history_window;
mod ongoing_live_roster;
include!("bridge/current_game.rs");
include!("bridge/encounters.rs");
include!("bridge/match_normalization.rs");
include!("bridge/match_perks.rs");
include!("bridge/client_discovery.rs");
include!("bridge/lcu_http.rs");
include!("bridge/opgg.rs");
include!("bridge/lcu_assets.rs");

pub(crate) async fn automation_lcu_post_empty(path: &str) -> Result<(), BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let url = format!(
        "{}://127.0.0.1:{}{path}",
        connection.protocol, connection.port
    );
    let started = Instant::now();
    let response = client
        .post(&url)
        .basic_auth("riot", Some(&connection.token))
        .send()
        .await
        .map_err(|_| {
            record_lcu(path, started, None, None);
            invalidate_lcu_connection();
            BridgeError::LeagueClientRequest("local League Client connection failed".to_owned())
        })?;
    record_lcu(
        path,
        started,
        Some(response.status().as_u16()),
        response.content_length(),
    );
    response.error_for_status().map(|_| ()).map_err(|error| {
        BridgeError::LeagueClientRequest(format!(
            "League Client returned HTTP {}",
            error
                .status()
                .map(|status| status.as_u16())
                .unwrap_or_default()
        ))
    })
}

pub(crate) async fn automation_lcu_patch_json(path: &str, body: &Value) -> Result<(), BridgeError> {
    let connection = find_lcu_connection().ok_or(BridgeError::LeagueClientUnavailable)?;
    let client = lcu_client()?;
    let url = format!(
        "{}://127.0.0.1:{}{path}",
        connection.protocol, connection.port
    );
    let started = Instant::now();
    let response = client
        .patch(&url)
        .basic_auth("riot", Some(&connection.token))
        .json(body)
        .send()
        .await
        .map_err(|_| {
            record_lcu(path, started, None, None);
            invalidate_lcu_connection();
            BridgeError::LeagueClientRequest("local League Client connection failed".to_owned())
        })?;
    record_lcu(
        path,
        started,
        Some(response.status().as_u16()),
        response.content_length(),
    );
    response.error_for_status().map(|_| ()).map_err(|error| {
        BridgeError::LeagueClientRequest(format!(
            "League Client returned HTTP {}",
            error
                .status()
                .map(|status| status.as_u16())
                .unwrap_or_default()
        ))
    })
}
