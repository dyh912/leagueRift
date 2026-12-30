#[tauri::command]
pub fn bridge_capabilities() -> BridgeCapabilities {
    // 仅上报已缓存的安装路径。完整路径探测会检查每个
    // 固定磁盘卷且可能在不可用介质上挂起，因此 get_client_state
    // 会在壳层就绪后调度到单个专用后台线程中执行。
    let installations = cached_client_installation_paths().unwrap_or_default();
    BridgeCapabilities {
        platform: "windows",
        can_launch_tcls: installations.tcls.is_some(),
        can_launch_we_game: installations.wegame.is_some(),
        can_launch_riot_client: installations.riot_client.is_some(),
        can_read_league_client: true,
        can_collect_snapshots: true,
    }
}

#[tauri::command]
pub async fn get_client_state() -> GameClientState {
    let installation_scan_pending = cached_client_installation_paths().is_none();
    let installations = client_installations();
    let system = refreshed_system();
    let mut has_wegame = false;
    let mut has_league_client = false;
    let mut has_league_ux = false;

    for process in system.processes().values() {
        let name = process.name().to_string_lossy().to_ascii_lowercase();
        if name == "leagueclientux.exe" {
            has_league_ux = true;
        } else if name == "leagueclient.exe" {
            has_league_client = true;
        } else if name.contains("wegame") {
            has_wegame = true;
        }
    }

    let detected_clients = detect_lcu_clients(&system);
    prune_client_preview_cache(&detected_clients);
    let active_client = active_lcu_client_from(&detected_clients);
    store_lcu_connection(active_client.as_ref());
    let has_lcu_connection = active_client.is_some();
    let phase = if has_lcu_connection {
        "ready"
    } else if has_league_ux || has_league_client {
        "launching"
    } else if has_wegame {
        "authenticating"
    } else {
        "offline"
    };
    let connection_status = if has_lcu_connection {
        "connected"
    } else if detected_clients.len() > 1 {
        "multiple-clients"
    } else if has_league_ux || has_league_client {
        "connecting"
    } else {
        "disconnected"
    };
    let client = lcu_client().ok();
    let mut connectable_clients = Vec::new();
    for detected in &detected_clients {
        let preview = match client.as_ref() {
            Some(client) => client_preview_for(detected, client).await,
            None => cached_client_preview(detected.pid),
        };
        connectable_clients.push(connectable_client_state(detected, preview));
    }
    let active_preview = active_client
        .as_ref()
        .and_then(|detected| cached_client_preview(detected.pid));

    GameClientState {
        phase,
        connection_status,
        region: active_client.as_ref().and_then(|detected| {
            detected
                .connection
                .rso_platform_id
                .clone()
                .or_else(|| detected.connection.region.clone())
        }),
        account_name: active_preview.and_then(|preview| preview.game_name),
        auto_connect: AUTO_CONNECT_LCU,
        poll_interval_ms: if has_lcu_connection && !installation_scan_pending {
            CLIENT_CMD_LONG_POLL_INTERVAL_MS
        } else {
            CLIENT_CMD_DEFAULT_POLL_INTERVAL_MS
        },
        active_client_pid: active_client.map(|detected| detected.pid),
        installations,
        connectable_clients,
        updated_at: now_iso8601(),
    }
}

#[tauri::command]
pub async fn launch_tcls() -> Result<(), BridgeError> {
    let executable = tokio::task::spawn_blocking(|| {
        client_installation_paths().tcls.or_else(find_tcls)
    })
        .await
        .ok()
        .flatten()
        .ok_or(BridgeError::TclsNotFound)?;
    launch_executable(executable, &[])
}

#[tauri::command]
pub async fn launch_wegame() -> Result<(), BridgeError> {
    let executable = tokio::task::spawn_blocking(|| {
        client_installation_paths().wegame.or_else(find_wegame)
    })
        .await
        .ok()
        .flatten()
        .ok_or(BridgeError::WeGameNotFound)?;
    launch_executable(executable, &[])
}

#[tauri::command]
pub async fn launch_riot_client() -> Result<(), BridgeError> {
    let executable = tokio::task::spawn_blocking(|| {
        client_installation_paths().riot_client.or_else(find_riot_client)
    })
        .await
        .ok()
        .flatten()
        .ok_or(BridgeError::RiotClientNotFound)?;
    launch_executable(
        executable,
        &[
            "--launch-product=league_of_legends",
            "--launch-patchline=live",
        ],
    )
}

#[tauri::command]
pub fn connect_league_client(pid: u32) -> Result<(), BridgeError> {
    let system = refreshed_system();
    let detected_clients = detect_lcu_clients(&system);
    if detected_clients.iter().any(|client| client.pid == pid) {
        set_selected_lcu_pid(Some(pid));
        return Ok(());
    }
    Err(BridgeError::LeagueClientUnavailable)
}

#[tauri::command]
pub fn restart_league_ux() -> Result<(), BridgeError> {
    let system = refreshed_system();
    let mut found = false;
    let mut killed = false;

    for process in system.processes().values() {
        if process
            .name()
            .to_string_lossy()
            .eq_ignore_ascii_case("LeagueClientUx.exe")
        {
            found = true;
            killed = process.kill() || killed;
        }
    }

    if !found {
        return Err(BridgeError::LeagueClientUnavailable);
    }
    invalidate_lcu_connection();
    if !killed {
        return Err(BridgeError::LeagueClientRequest(
            "无法结束 LeagueClientUx.exe".to_owned(),
        ));
    }
    Ok(())
}
