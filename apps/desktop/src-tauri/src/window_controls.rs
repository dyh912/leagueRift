use std::sync::Mutex;

use tauri::{
    App, AppHandle, CloseRequestApi, Emitter, Manager, State, Window, WindowEvent,
    menu::{MenuBuilder, MenuEvent},
    tray::TrayIconBuilder,
};

#[derive(Clone, Copy, PartialEq)]
enum CloseStrategy {
    Tray,
    Quit,
    Ask,
}

impl CloseStrategy {
    fn parse(value: &str) -> Self {
        match value {
            "quit" => Self::Quit,
            "ask" => Self::Ask,
            _ => Self::Tray,
        }
    }
}

pub struct WindowControlState {
    close_strategy: Mutex<CloseStrategy>,
    pending_close: Mutex<Option<CloseRequestApi>>,
}

impl Default for WindowControlState {
    fn default() -> Self {
        Self {
            close_strategy: Mutex::new(CloseStrategy::Tray),
            pending_close: Mutex::new(None),
        }
    }
}

pub fn initialize(app: &mut App) -> tauri::Result<()> {
    app.manage(WindowControlState::default());

    let menu = MenuBuilder::new(app.handle())
        .text("leaguerift-tray-show", "显示 LeagueRift")
        .text("leaguerift-tray-quit", "退出")
        .build()?;

    let mut tray_builder = TrayIconBuilder::with_id("leaguerift-main")
        .menu(&menu)
        .tooltip("LeagueRift");
    if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
    }

    tray_builder
        .on_menu_event(handle_tray_menu_event)
        .build(app.handle())?;

    Ok(())
}

pub fn handle_window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }

    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    let state = window.app_handle().state::<WindowControlState>();
    let strategy = *state
        .close_strategy
        .lock()
        .expect("close strategy lock poisoned");

    match strategy {
        CloseStrategy::Quit => {}
        CloseStrategy::Tray => {
            api.prevent_close();
            if let Some(main_window) = window.app_handle().get_webview_window("main") {
                let _ = main_window.hide();
            }
        }
        CloseStrategy::Ask => {
            api.prevent_close();
            let mut pending = state
                .pending_close
                .lock()
                .expect("pending close lock poisoned");
            if pending.is_none() {
                *pending = Some(api.clone());
                let _ = window.emit("leaguerift://close-request", ());
            }
        }
    }
}

fn handle_tray_menu_event(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        "leaguerift-tray-show" => show_main_window(app),
        "leaguerift-tray-quit" => app.exit(0),
        _ => {}
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn set_close_strategy(
    strategy: String,
    state: State<'_, WindowControlState>,
) -> Result<(), String> {
    let mut current = state
        .close_strategy
        .lock()
        .map_err(|_| "close strategy lock poisoned".to_string())?;
    *current = CloseStrategy::parse(&strategy);
    Ok(())
}

#[tauri::command]
pub fn respond_close_request(
    minimize_to_tray: bool,
    app: AppHandle,
    state: State<'_, WindowControlState>,
) -> Result<(), String> {
    let pending = state
        .pending_close
        .lock()
        .map_err(|_| "pending close lock poisoned".to_string())?
        .take();
    if pending.is_none() {
        return Ok(());
    }

    if minimize_to_tray {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.hide();
        }
    } else {
        app.exit(0);
    }
    Ok(())
}
