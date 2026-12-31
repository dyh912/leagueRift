mod ai_coach;
mod automation;
pub(crate) mod bridge;
mod encounter_history;
mod game_asset_disk;
mod local_api;
mod mcp;
mod saved_players;
mod window_controls;

use ai_coach::{
    AiCoachState, ai_coach_analyze_match, ai_coach_clear_cues, ai_coach_emit_demo_cue,
    ai_coach_get_live_telemetry, ai_coach_get_state, ai_coach_test_llm, ai_coach_update_config,
};
use automation::{
    AutomationState, automation_cancel_pending, automation_get_state, automation_set_paused,
    automation_update_config,
};
use bridge::{
    apply_opgg_item_set, apply_opgg_runes, apply_opgg_summoner_spells, backfill_encounters,
    bridge_capabilities, collect_current_account, connect_league_client, delete_encountered_game,
    get_client_state, get_current_game_identity_snapshot, get_current_game_player_summaries,
    get_current_game_player_summary, get_current_game_snapshot, get_encounter_summary,
    get_encountered_player, get_friend_match_history, get_friend_rankings,
    get_game_data_registry, get_hero_ranking, get_hero_ranking_diagnostics, get_league_snapshot,
    get_match_core_detail, get_match_detail, get_match_history_page, get_match_timeline,
    get_opgg_champion_assistant, get_opgg_metadata, get_opgg_rankings, get_player_asset_summary,
    get_player_champion_mastery, get_player_profile, get_player_ranked,
    get_player_summoner_identity, get_queue_metadata, get_rank_history_snapshot,
    get_remote_live_game, get_request_diagnostics, get_wegame_session_status,
    launch_remote_spectate, launch_riot_client, launch_tcls, launch_wegame,
    query_encountered_games, record_encountered_games, restart_league_ux, search_player_profile,
    sync_encounter_gameflow,
};
use local_api::get_local_api_status;
use mcp::{McpServerState, mcp_get_state, mcp_regenerate_token, mcp_test_tool, mcp_update_config};
use saved_players::{
    delete_saved_player, get_saved_player, list_saved_players, upsert_saved_player,
};
use tauri::{Manager, RunEvent};
use window_controls::{handle_window_event, initialize, respond_close_request, set_close_strategy};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .register_asynchronous_uri_scheme_protocol("leaguerift", |_context, request, responder| {
            let path = request
                .uri()
                .path_and_query()
                .map(|value| value.as_str())
                .unwrap_or(request.uri().path())
                .to_owned();
            tauri::async_runtime::spawn(async move {
                responder.respond(bridge::serve_lcu_asset(&path).await);
            });
        })
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|error| Box::<dyn std::error::Error>::from(error.to_string()))?;
            bridge::initialize_game_asset_disk_cache(app_data_dir.join("game-data"));
            app.manage(
                encounter_history::EncounterDatabase::open(&app_data_dir)
                    .map_err(|error| Box::<dyn std::error::Error>::from(error))?,
            );
            app.manage(AutomationState::open(&app_data_dir));
            app.manage(AiCoachState::open(&app_data_dir));
            let mcp_state = McpServerState::open(&app_data_dir);
            let mcp_boot_enabled = mcp_state.snapshot().config.enabled;
            app.manage(mcp_state);
            app.manage(bridge::WeGameSessionState::start());
            app.manage(bridge::player_search::PlayerSearchState::default());
            initialize(app)?;
            if mcp_boot_enabled {
                let boot_handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(state) = boot_handle.try_state::<McpServerState>() {
                        state.sync_server(boot_handle.clone()).await;
                    }
                });
            }
            tauri::async_runtime::spawn(bridge::start_lcu_event_bridge(app.handle().clone()));
            Ok(())
        })
        .on_window_event(handle_window_event)
        .invoke_handler(tauri::generate_handler![
            bridge_capabilities,
            get_client_state,
            bridge::get_replay_configuration,
            bridge::get_replay_metadata,
            bridge::create_replay_metadata,
            bridge::download_replay,
            bridge::watch_replay,
            bridge::get_replays_path,
            launch_tcls,
            launch_wegame,
            launch_riot_client,
            connect_league_client,
            restart_league_ux,
            collect_current_account,
            get_league_snapshot,
            get_rank_history_snapshot,
            get_match_history_page,
            get_friend_match_history,
            get_queue_metadata,
            get_current_game_snapshot,
            get_current_game_identity_snapshot,
            get_current_game_player_summary,
            get_current_game_player_summaries,
            get_encounter_summary,
            get_encountered_player,
            query_encountered_games,
            delete_encountered_game,
            sync_encounter_gameflow,
            record_encountered_games,
            backfill_encounters,
            upsert_saved_player,
            get_saved_player,
            list_saved_players,
            delete_saved_player,
            get_match_detail,
            get_match_core_detail,
            get_match_timeline,
            get_game_data_registry,
            bridge::clear_game_asset_cache,
            bridge::game_asset_cache_metrics,
            get_friend_rankings,
            get_hero_ranking,
            get_hero_ranking_diagnostics,
            get_request_diagnostics,
            get_remote_live_game,
            launch_remote_spectate,
            get_wegame_session_status,
            get_player_profile,
            get_player_summoner_identity,
            get_player_ranked,
            get_player_asset_summary,
            get_player_champion_mastery,
            search_player_profile,
            bridge::player_search::search_player_profiles,
            bridge::player_search::cancel_player_search,
            bridge::player_search::friends::get_player_search_friends,
            bridge::player_search::friends::launch_search_friend_spectate,
            get_opgg_champion_assistant,
            get_opgg_metadata,
            get_opgg_rankings,
            apply_opgg_item_set,
            apply_opgg_runes,
            apply_opgg_summoner_spells,
            get_local_api_status,
            automation_get_state,
            automation_update_config,
            automation_set_paused,
            automation_cancel_pending,
            ai_coach_get_state,
            ai_coach_update_config,
            ai_coach_test_llm,
            ai_coach_analyze_match,
            ai_coach_get_live_telemetry,
            ai_coach_emit_demo_cue,
            ai_coach_clear_cues,
            mcp_get_state,
            mcp_update_config,
            mcp_regenerate_token,
            mcp_test_tool,
            respond_close_request,
            set_close_strategy
        ])
        .build(tauri::generate_context!())
        .expect("failed to build LeagueRift");
    app.run(|handle, event| {
        if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
            if let Some(state) = handle.try_state::<bridge::WeGameSessionState>() {
                state.stop();
            }
            if let Some(mcp_state) = handle.try_state::<McpServerState>() {
                mcp_state.stop();
            }
            if let Some(coach_state) = handle.try_state::<AiCoachState>() {
                coach_state.stop();
            }
        }
    });
}
