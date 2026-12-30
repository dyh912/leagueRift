const LCU_CONNECTION_CACHE_TTL: Duration = Duration::from_secs(3);
const LCU_MISSING_CONNECTION_CACHE_TTL: Duration = Duration::from_millis(1_000);

struct CachedLcuConnection {
    active: Option<DetectedLeagueClient>,
    validated_at: Instant,
}

static LCU_CONNECTION_CACHE: OnceLock<Mutex<Option<CachedLcuConnection>>> = OnceLock::new();

fn is_league_client_process_name(name: &std::ffi::OsStr) -> bool {
    let name = name.to_string_lossy();
    name.eq_ignore_ascii_case("LeagueClientUx.exe") || name.eq_ignore_ascii_case("LeagueClient.exe")
}

/// 仅获取所有进程的名称，仅对英雄联盟客户端进程读取可执行路径与命令行。
/// 此前 `ProcessRefreshKind::everything()` 会在每次 LCU 请求时读取
/// 系统内全部进程的命令行、内存、磁盘、用户及环境变量，
/// 导致每个图标和接口调用都要付出全量系统扫描的开销。
fn refreshed_system() -> System {
    let mut system = System::new();
    system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing(),
    );
    let league_pids = system
        .processes()
        .values()
        .filter(|process| is_league_client_process_name(process.name()))
        .map(|process| process.pid())
        .collect::<Vec<_>>();
    if !league_pids.is_empty() {
        system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&league_pids),
            false,
            ProcessRefreshKind::nothing()
                .with_exe(UpdateKind::OnlyIfNotSet)
                .with_cmd(UpdateKind::OnlyIfNotSet),
        );
    }
    system
}

fn lcu_connection_cache() -> &'static Mutex<Option<CachedLcuConnection>> {
    LCU_CONNECTION_CACHE.get_or_init(|| Mutex::new(None))
}

fn store_lcu_connection(active: Option<&DetectedLeagueClient>) {
    if let Ok(mut cache) = lcu_connection_cache().lock() {
        *cache = Some(CachedLcuConnection {
            active: active.cloned(),
            validated_at: Instant::now(),
        });
    }
}

/// 清除已缓存的 LCU 连接，以便下次请求重新扫描进程。
fn invalidate_lcu_connection() {
    if let Ok(mut cache) = lcu_connection_cache().lock() {
        *cache = None;
    }
}

fn lcu_process_alive(pid: u32) -> bool {
    let mut system = System::new();
    let pid = Pid::from_u32(pid);
    system.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing(),
    );
    system
        .process(pid)
        .is_some_and(|process| is_league_client_process_name(process.name()))
}

enum CachedLcuLookup {
    Fresh(Option<LcuConnection>),
    Revalidate(DetectedLeagueClient),
    Miss,
}

fn cached_lcu_lookup() -> CachedLcuLookup {
    let Ok(cache) = lcu_connection_cache().lock() else {
        return CachedLcuLookup::Miss;
    };
    let Some(cached) = cache.as_ref() else {
        return CachedLcuLookup::Miss;
    };
    let age = cached.validated_at.elapsed();
    match cached.active.as_ref() {
        Some(active) if selected_lcu_pid().is_some_and(|pid| pid != active.pid) => {
            CachedLcuLookup::Miss
        }
        Some(active) if age < LCU_CONNECTION_CACHE_TTL => {
            CachedLcuLookup::Fresh(Some(active.connection.clone()))
        }
        Some(active) => CachedLcuLookup::Revalidate(active.clone()),
        None if age < LCU_MISSING_CONNECTION_CACHE_TTL => CachedLcuLookup::Fresh(None),
        None => CachedLcuLookup::Miss,
    }
}

fn find_lcu_connection() -> Option<LcuConnection> {
    match cached_lcu_lookup() {
        CachedLcuLookup::Fresh(connection) => return connection,
        CachedLcuLookup::Revalidate(active) => {
            // 定向刷新单个 PID 的开销远低于全量进程扫描。
            if lcu_process_alive(active.pid) {
                store_lcu_connection(Some(&active));
                return Some(active.connection);
            }
        }
        CachedLcuLookup::Miss => {}
    }
    let started = Instant::now();
    let system = refreshed_system();
    let active = active_lcu_client_from(&detect_lcu_clients(&system));
    store_lcu_connection(active.as_ref());
    #[cfg(debug_assertions)]
    eprintln!(
        "[lcu] full client scan took {} ms (connected: {})",
        started.elapsed().as_millis(),
        active.is_some()
    );
    #[cfg(not(debug_assertions))]
    let _ = started;
    active.map(|client| client.connection)
}

fn selected_lcu_pid_cell() -> &'static Mutex<Option<u32>> {
    SELECTED_LCU_PID.get_or_init(|| Mutex::new(None))
}

fn set_selected_lcu_pid(pid: Option<u32>) {
    if let Ok(mut selected) = selected_lcu_pid_cell().lock() {
        if *selected == pid {
            return;
        }
        *selected = pid;
    }
    invalidate_lcu_connection();
}

fn selected_lcu_pid() -> Option<u32> {
    selected_lcu_pid_cell()
        .lock()
        .ok()
        .and_then(|selected| *selected)
}

fn active_lcu_client_from(clients: &[DetectedLeagueClient]) -> Option<DetectedLeagueClient> {
    if let Some(pid) = selected_lcu_pid() {
        if let Some(client) = clients.iter().find(|client| client.pid == pid) {
            return Some(client.clone());
        }
        set_selected_lcu_pid(None);
    }
    if AUTO_CONNECT_LCU && clients.len() == 1 {
        return clients.first().cloned();
    }
    None
}

fn detect_lcu_clients(system: &System) -> Vec<DetectedLeagueClient> {
    let mut clients = Vec::new();
    let mut seen = HashSet::new();

    for process in system.processes().values() {
        if !is_league_client_process_name(process.name()) {
            continue;
        }
        let pid = process.pid().as_u32();
        if !seen.insert(pid) {
            continue;
        }
        let connection = process_command_line(pid)
            .as_deref()
            .and_then(parse_lcu_command_line)
            .or_else(|| parse_lcu_connection(process.cmd()))
            .or_else(|| {
                process
                    .exe()
                    .and_then(Path::parent)
                    .map(|directory| directory.join("lockfile"))
                    .and_then(|path| read_lcu_lockfile(&path))
            });
        if let Some(connection) = connection {
            clients.push(DetectedLeagueClient { pid, connection });
        }
    }

    clients.sort_by_key(|client| client.pid);
    clients
}

fn client_preview_cache() -> &'static Mutex<HashMap<u32, ClientPreviewCache>> {
    CLIENT_PREVIEW_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn prune_client_preview_cache(clients: &[DetectedLeagueClient]) {
    let live_pids = clients
        .iter()
        .map(|client| client.pid)
        .collect::<HashSet<_>>();
    if let Ok(mut cache) = client_preview_cache().lock() {
        cache.retain(|pid, _| live_pids.contains(pid));
    }
}

fn cached_client_preview(pid: u32) -> Option<ClientPreviewCache> {
    client_preview_cache()
        .lock()
        .ok()
        .and_then(|cache| cache.get(&pid).cloned())
}

async fn client_preview_for(
    detected: &DetectedLeagueClient,
    client: &Client,
) -> Option<ClientPreviewCache> {
    if let Some(preview) = cached_client_preview(detected.pid) {
        return Some(preview);
    }
    let summoner = lcu_get::<LcuSummoner>(
        client,
        &detected.connection,
        "/lol-summoner/v1/current-summoner",
    )
    .await
    .ok()?;
    let preview = ClientPreviewCache {
        game_name: Some(normalized_summoner_name(&summoner)),
        tag_line: summoner.tag_line,
        profile_icon_id: summoner.profile_icon_id,
        summoner_level: summoner.summoner_level,
    };
    if let Ok(mut cache) = client_preview_cache().lock() {
        cache.insert(detected.pid, preview.clone());
    }
    Some(preview)
}

fn connectable_client_state(
    detected: &DetectedLeagueClient,
    preview: Option<ClientPreviewCache>,
) -> ConnectableLeagueClient {
    ConnectableLeagueClient {
        pid: detected.pid,
        region: detected.connection.region.clone(),
        rso_platform_id: detected.connection.rso_platform_id.clone(),
        game_name: preview
            .as_ref()
            .and_then(|preview| preview.game_name.clone()),
        tag_line: preview
            .as_ref()
            .and_then(|preview| preview.tag_line.clone()),
        profile_icon_id: preview.as_ref().and_then(|preview| preview.profile_icon_id),
        summoner_level: preview.as_ref().and_then(|preview| preview.summoner_level),
        detected_at: now_iso8601(),
    }
}

#[cfg(windows)]
fn launch_executable(executable: PathBuf, args: &[&str]) -> Result<(), BridgeError> {
    if !executable.is_file() {
        return Err(BridgeError::LaunchFailed(format!(
            "launcher path no longer exists: {}",
            executable.display()
        )));
    }
    let mut command = Command::new("cmd.exe");
    command.args(windows_shell_launch_args(&executable, args));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| BridgeError::LaunchFailed(error.to_string()))
}

#[cfg(not(windows))]
fn launch_executable(executable: PathBuf, args: &[&str]) -> Result<(), BridgeError> {
    if !executable.is_file() {
        return Err(BridgeError::LaunchFailed(format!(
            "launcher path no longer exists: {}",
            executable.display()
        )));
    }
    let mut command = Command::new(&executable);
    if let Some(parent) = executable
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        command.current_dir(parent);
    }
    command.args(args);
    command
        .spawn()
        .map(|_| ())
        .map_err(|error| BridgeError::LaunchFailed(error.to_string()))
}

fn windows_shell_launch_args(executable: &Path, args: &[&str]) -> Vec<OsString> {
    let mut command_args = vec![
        OsString::from("/C"),
        OsString::from("start"),
        OsString::new(),
    ];
    if let Some(parent) = executable
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        command_args.push(OsString::from("/D"));
        command_args.push(parent.as_os_str().to_os_string());
    }
    command_args.push(executable.as_os_str().to_os_string());
    command_args.extend(args.iter().map(OsString::from));
    command_args
}

#[cfg(windows)]
fn query_registry_string(key: &str, value: &str) -> Option<String> {
    use windows_sys::Win32::System::Registry::{
        HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_EXPAND_SZ, RRF_RT_REG_SZ, RegGetValueW,
    };

    let (hive, subkey) = if let Some(subkey) = key.strip_prefix("HKCU\\") {
        (HKEY_CURRENT_USER, subkey)
    } else if let Some(subkey) = key.strip_prefix("HKLM\\") {
        (HKEY_LOCAL_MACHINE, subkey)
    } else {
        return None;
    };
    let subkey = subkey.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
    let value = value.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
    let flags = RRF_RT_REG_SZ | RRF_RT_REG_EXPAND_SZ;
    let mut bytes = 0_u32;
    // 直接读取 Unicode：在中文 Windows 下无控制台启动 reg.exe 时
    // 会输出 CP936 字节流，无法按 UTF-8 路径解码。
    if unsafe {
        RegGetValueW(
            hive,
            subkey.as_ptr(),
            value.as_ptr(),
            flags,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut bytes,
        )
    } != 0 || bytes < 2 || bytes > 32 * 1024 || bytes % 2 != 0
    {
        return None;
    }
    let mut buffer = vec![0_u16; bytes as usize / 2];
    if unsafe {
        RegGetValueW(
            hive,
            subkey.as_ptr(),
            value.as_ptr(),
            flags,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut bytes,
        )
    } != 0 || bytes as usize > buffer.len() * 2 || bytes % 2 != 0
    {
        return None;
    }
    let end = buffer.iter().position(|&unit| unit == 0).unwrap_or(bytes as usize / 2);
    let result = String::from_utf16(&buffer[..end]).ok()?.trim().to_owned();
    (!result.is_empty()).then_some(result)
}

#[cfg(not(windows))]
fn query_registry_string(_key: &str, _value: &str) -> Option<String> {
    None
}

fn query_registry_default_string(key: &str) -> Option<String> {
    query_registry_string(key, "")
}

fn parse_default_icon_path(value: &str) -> Option<String> {
    let value = value.trim();
    if value.is_empty() {
        return None;
    }
    if let Some(start) = value.find('"') {
        let rest = &value[start + 1..];
        let end = rest.find('"')?;
        let path = rest[..end].trim();
        return (!path.is_empty()).then(|| path.to_owned());
    }
    let path = value.split(',').next()?.trim();
    (!path.is_empty()).then(|| path.to_owned())
}

fn parse_lcu_connection(args: &[OsString]) -> Option<LcuConnection> {
    let port = find_argument(args, "--app-port=")?.parse().ok()?;
    let token = find_argument(args, "--remoting-auth-token=")?.to_owned();
    let region = find_argument(args, "--region=").map(str::to_owned);
    let rso_platform_id = find_argument(args, "--rso_platform_id=").map(str::to_owned);
    Some(LcuConnection {
        protocol: "https".to_owned(),
        port,
        token,
        region,
        rso_platform_id,
    })
}

fn parse_lcu_command_line(command_line: &str) -> Option<LcuConnection> {
    let port = find_command_line_argument(command_line, "--app-port=")?
        .parse()
        .ok()?;
    let token = find_command_line_argument(command_line, "--remoting-auth-token=")?.to_owned();
    let region = find_command_line_argument(command_line, "--region=").map(str::to_owned);
    let rso_platform_id =
        find_command_line_argument(command_line, "--rso_platform_id=").map(str::to_owned);
    Some(LcuConnection {
        protocol: "https".to_owned(),
        port,
        token,
        region,
        rso_platform_id,
    })
}

fn find_command_line_argument<'a>(command_line: &'a str, prefix: &str) -> Option<&'a str> {
    command_line
        .split_whitespace()
        .map(|argument| argument.trim_matches('"'))
        .find_map(|argument| argument.strip_prefix(prefix))
        .filter(|value| !value.is_empty())
}

#[cfg(windows)]
fn process_command_line(process_id: u32) -> Option<String> {
    type Handle = *mut c_void;

    #[repr(C)]
    struct UnicodeString {
        length: u16,
        maximum_length: u16,
        buffer: *const u16,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(desired_access: u32, inherit_handle: i32, process_id: u32) -> Handle;
        fn CloseHandle(handle: Handle) -> i32;
    }

    #[link(name = "ntdll")]
    unsafe extern "system" {
        fn NtQueryInformationProcess(
            process_handle: Handle,
            process_information_class: u32,
            process_information: *mut c_void,
            process_information_length: u32,
            return_length: *mut u32,
        ) -> i32;
    }

    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const PROCESS_COMMAND_LINE_INFORMATION: u32 = 60;

    let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process_id) };
    if handle.is_null() {
        return None;
    }

    let result = (|| {
        let mut required_length = 0_u32;
        unsafe {
            NtQueryInformationProcess(
                handle,
                PROCESS_COMMAND_LINE_INFORMATION,
                std::ptr::null_mut(),
                0,
                &mut required_length,
            );
        }
        if required_length == 0 || required_length > 1024 * 1024 {
            return None;
        }

        let mut storage = vec![0_u8; required_length as usize];
        let status = unsafe {
            NtQueryInformationProcess(
                handle,
                PROCESS_COMMAND_LINE_INFORMATION,
                storage.as_mut_ptr().cast(),
                required_length,
                &mut required_length,
            )
        };
        if status != 0 || storage.len() < std::mem::size_of::<UnicodeString>() {
            return None;
        }

        let command_line = unsafe { &*(storage.as_ptr().cast::<UnicodeString>()) };
        if command_line.buffer.is_null() || command_line.length == 0 {
            return None;
        }
        let code_units = unsafe {
            std::slice::from_raw_parts(command_line.buffer, usize::from(command_line.length) / 2)
        };
        Some(String::from_utf16_lossy(code_units))
    })();

    unsafe {
        CloseHandle(handle);
    }
    result
}

#[cfg(not(windows))]
fn process_command_line(_process_id: u32) -> Option<String> {
    None
}

fn read_lcu_lockfile(path: &Path) -> Option<LcuConnection> {
    let contents = fs::read_to_string(path).ok()?;
    parse_lcu_lockfile(&contents)
}

fn parse_lcu_lockfile(contents: &str) -> Option<LcuConnection> {
    if contents.len() > 4096 {
        return None;
    }
    let mut fields = contents.trim().split(':');
    let process_name = fields.next()?;
    let _pid = fields.next()?.parse::<u32>().ok()?;
    let port = fields.next()?.parse::<u16>().ok()?;
    let token = fields.next()?.to_owned();
    let protocol = fields.next()?.to_ascii_lowercase();
    if fields.next().is_some()
        || process_name.is_empty()
        || token.is_empty()
        || !matches!(protocol.as_str(), "http" | "https")
    {
        return None;
    }
    Some(LcuConnection {
        protocol,
        port,
        token,
        region: None,
        rso_platform_id: None,
    })
}

fn find_argument<'a>(args: &'a [OsString], prefix: &str) -> Option<&'a str> {
    args.iter()
        .filter_map(|arg| arg.to_str())
        .find_map(|arg| arg.strip_prefix(prefix))
}

fn client_installations() -> Vec<ClientInstallation> {
    request_client_installation_scan();
    let paths = cached_client_installation_paths().unwrap_or_default();
    [
        ("tcls", "TCLS 客户端", paths.tcls),
        ("wegame", "WeGame", paths.wegame),
        ("riot", "Riot Client", paths.riot_client),
    ]
    .into_iter()
    .map(|(kind, name, path)| ClientInstallation {
        kind,
        name,
        path: path.as_ref().map(|path| path.display().to_string()),
        available: path.is_some(),
    })
    .collect()
}

fn client_installation_paths() -> ClientInstallationPaths {
    if let Some(paths) = cached_client_installation_paths() {
        return paths;
    }
    let paths = detect_client_installation_paths();
    store_client_installation_paths(paths.clone());
    paths
}

fn cached_client_installation_paths() -> Option<ClientInstallationPaths> {
    let cache = CLIENT_INSTALLATION_CACHE.get_or_init(|| Mutex::new(None));
    cache.lock().ok().and_then(|guard| {
        guard.as_ref().and_then(|cached| {
            (cached.detected_at.elapsed() < CLIENT_INSTALLATION_CACHE_TTL)
                .then(|| cached.paths.clone())
        })
    })
}

fn store_client_installation_paths(paths: ClientInstallationPaths) {
    let cache = CLIENT_INSTALLATION_CACHE.get_or_init(|| Mutex::new(None));
    if let Ok(mut guard) = cache.lock() {
        *guard = Some(CachedClientInstallationPaths {
            detected_at: Instant::now(),
            paths,
        });
    }
}

fn request_client_installation_scan() {
    if cached_client_installation_paths().is_some()
        || CLIENT_INSTALLATION_SCAN_ACTIVE.swap(true, std::sync::atomic::Ordering::AcqRel)
    {
        return;
    }

    let spawn_result = std::thread::Builder::new()
        .name("leaguerift-install-discovery".to_owned())
        .spawn(|| {
            let paths = detect_client_installation_paths();
            store_client_installation_paths(paths);
            CLIENT_INSTALLATION_SCAN_ACTIVE.store(false, std::sync::atomic::Ordering::Release);
        });
    if spawn_result.is_err() {
        CLIENT_INSTALLATION_SCAN_ACTIVE.store(false, std::sync::atomic::Ordering::Release);
    }
}

fn detect_client_installation_paths() -> ClientInstallationPaths {
    // 仅枚举一次英雄联盟根目录；此前 CLS 与 WeGame 会在同一次启动能力探测中
    // 各自独立扫描全部磁盘卷。
    let league_roots = lol_install_roots();
    ClientInstallationPaths {
        tcls: find_tcls_in_roots(&league_roots),
        wegame: find_wegame_in_roots(&league_roots),
        riot_client: find_riot_client(),
    }
}

fn first_existing_file(candidates: impl IntoIterator<Item = PathBuf>) -> Option<PathBuf> {
    candidates.into_iter().find(|path| path.is_file())
}

fn unique_existing_dirs(candidates: impl IntoIterator<Item = PathBuf>) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    candidates
        .into_iter()
        .filter(|path| path.is_dir())
        .filter(|path| {
            let key = path.to_string_lossy().to_ascii_lowercase();
            seen.insert(key)
        })
        .collect()
}

fn unique_paths(candidates: impl IntoIterator<Item = PathBuf>) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    candidates
        .into_iter()
        .filter(|path| {
            let key = path.to_string_lossy().to_ascii_lowercase();
            seen.insert(key)
        })
        .collect()
}

fn lol_install_roots() -> Vec<PathBuf> {
    let registry_roots = [
        (r"HKCU\Software\Tencent\LOL", "InstallPath"),
        (r"HKLM\SOFTWARE\WOW6432Node\Tencent\LOL", "InstallPath"),
        (r"HKLM\SOFTWARE\Tencent\LOL", "InstallPath"),
    ]
    .into_iter()
    .filter_map(|(key, value)| query_registry_string(key, value))
    .map(PathBuf::from);
    let registry_roots = unique_existing_dirs(registry_roots);
    let registered_launchers_found = find_tcls_in_roots(&registry_roots).is_some()
        && find_wegame_in_roots(&registry_roots).is_some();
    let fallback_registry_roots = registry_roots.clone();
    prefer_registered_install_roots(registry_roots, registered_launchers_found, || {
        unique_existing_dirs(
            fallback_registry_roots.into_iter().chain(
                fixed_drive_roots()
                    .into_iter()
                    .map(|drive| drive.join("WeGameApps").join("英雄联盟")),
            ),
        )
    })
}

fn prefer_registered_install_roots(
    registry_roots: Vec<PathBuf>,
    registered_launchers_found: bool,
    disk_roots: impl FnOnce() -> Vec<PathBuf>,
) -> Vec<PathBuf> {
    // 在 Windows 上探测脱机固定卷可能无限期阻塞；
    // 通过注册表校验成功的安装路径无需再做整机磁盘扫描。
    if registered_launchers_found {
        registry_roots
    } else {
        disk_roots()
    }
}

fn find_tcls() -> Option<PathBuf> {
    find_tcls_in_roots(&lol_install_roots())
}

fn find_tcls_in_roots(roots: &[PathBuf]) -> Option<PathBuf> {
    let mut candidates = roots
        .iter()
        .flat_map(|root| {
            [
                root.join("Launcher").join("Client.exe"),
                root.join("TCLS").join("Client.exe"),
                root.join("Client.exe"),
            ]
        })
        .collect::<Vec<_>>();
    candidates.extend([
        PathBuf::from(r"C:\Program Files\Tencent\TCLS\Client.exe"),
        PathBuf::from(r"C:\Program Files (x86)\Tencent\TCLS\Client.exe"),
        PathBuf::from(r"D:\Tencent\TCLS\Client.exe"),
        PathBuf::from(r"D:\Program Files (x86)\Tencent\TCLS\Client.exe"),
    ]);
    first_existing_file(candidates)
}

fn find_wegame() -> Option<PathBuf> {
    find_wegame_in_roots(&lol_install_roots())
}

fn find_wegame_in_roots(roots: &[PathBuf]) -> Option<PathBuf> {
    find_wegame_launcher(roots).or_else(find_wegame_executable)
}

fn find_wegame_launcher(roots: &[PathBuf]) -> Option<PathBuf> {
    let candidates = roots
        .iter()
        .map(|root| root.join("WeGameLauncher").join("launcher.exe"));
    first_existing_file(candidates)
}

fn find_wegame_executable() -> Option<PathBuf> {
    let registry_candidate = query_registry_default_string(r"HKCU\wegame\DefaultIcon")
        .and_then(|value| parse_default_icon_path(&value))
        .map(PathBuf::from);
    let candidates = registry_candidate.into_iter().chain([
        PathBuf::from(r"C:\Program Files (x86)\Tencent\WeGame\wegame.exe"),
        PathBuf::from(r"C:\Program Files\Tencent\WeGame\wegame.exe"),
        PathBuf::from(r"D:\Program Files (x86)\Tencent\WeGame\wegame.exe"),
        PathBuf::from(r"D:\WeGame\wegame.exe"),
    ]);
    first_existing_file(candidates)
}

fn find_riot_client() -> Option<PathBuf> {
    let registry_candidates = [
        (r"HKCU\Software\Riot Games\Riot Client", "InstallPath"),
        (
            r"HKLM\SOFTWARE\WOW6432Node\Riot Games\Riot Client",
            "InstallPath",
        ),
        (r"HKLM\SOFTWARE\Riot Games\Riot Client", "InstallPath"),
    ]
    .into_iter()
    .filter_map(|(key, value)| query_registry_string(key, value))
    .map(PathBuf::from)
    .flat_map(riot_client_executable_candidates);
    let known_candidates = [
        PathBuf::from(r"C:\Riot Games\Riot Client\RiotClientServices.exe"),
        PathBuf::from(r"C:\Program Files\Riot Games\Riot Client\RiotClientServices.exe"),
        PathBuf::from(r"C:\Program Files (x86)\Riot Games\Riot Client\RiotClientServices.exe"),
        PathBuf::from(r"D:\Riot Games\Riot Client\RiotClientServices.exe"),
    ];
    first_existing_file(
        riot_client_installs_candidates()
            .into_iter()
            .chain(registry_candidates)
            .chain(known_candidates),
    )
}

fn riot_client_installs_candidates() -> Vec<PathBuf> {
    let program_data =
        env::var_os("ProgramData").unwrap_or_else(|| OsString::from(r"C:\ProgramData"));
    let installs_path = PathBuf::from(program_data)
        .join("Riot Games")
        .join("RiotClientInstalls.json");
    let installs = fs::read_to_string(installs_path)
        .ok()
        .and_then(|contents| serde_json::from_str::<RiotClientInstalls>(&contents).ok());
    installs
        .as_ref()
        .map(riot_client_paths_from_installs)
        .unwrap_or_default()
}

fn riot_client_paths_from_installs(installs: &RiotClientInstalls) -> Vec<PathBuf> {
    let associated = installs.associated_client.values().map(PathBuf::from);
    let direct = [installs.rc_default.as_ref(), installs.rc_live.as_ref()]
        .into_iter()
        .flatten()
        .map(PathBuf::from);
    unique_paths(
        associated
            .chain(direct)
            .flat_map(riot_client_executable_candidates),
    )
}

fn riot_client_executable_candidates(path: PathBuf) -> Vec<PathBuf> {
    if path
        .extension()
        .map(|extension| extension.to_string_lossy().eq_ignore_ascii_case("exe"))
        .unwrap_or(false)
    {
        return vec![path];
    }
    vec![
        path.join("RiotClientServices.exe"),
        path.join("Riot Client").join("RiotClientServices.exe"),
    ]
}

#[cfg(windows)]
fn fixed_drive_roots() -> Vec<PathBuf> {
    use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};

    // GetDriveTypeW 返回 3 表示固定磁盘；windows-sys 未导出 DRIVE_FIXED 常量。
    const DRIVE_FIXED: u32 = 3;

    let drive_mask = unsafe { GetLogicalDrives() };
    if drive_mask == 0 {
        return Vec::new();
    }

    fixed_drive_letters(drive_mask)
        .into_iter()
        .filter_map(|letter| {
            let root = format!("{letter}:\\");
            let wide_root = root.encode_utf16().chain(std::iter::once(0)).collect::<Vec<_>>();
            (unsafe { GetDriveTypeW(wide_root.as_ptr()) } == DRIVE_FIXED)
                .then(|| PathBuf::from(root))
        })
        .collect()
}

#[cfg(not(windows))]
fn fixed_drive_roots() -> Vec<PathBuf> {
    Vec::new()
}

fn fixed_drive_letters(mask: u32) -> Vec<char> {
    (0_u32..26)
        .filter_map(|index| {
            (mask & (1_u32 << index) != 0).then_some(char::from(b'A' + index as u8))
        })
        .collect()
}

fn now_iso8601() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lcu_connection_cache_serves_fresh_revalidates_stale_and_rescans_after_invalidate() {
        let client = DetectedLeagueClient {
            pid: 4242,
            connection: LcuConnection {
                protocol: "https".to_owned(),
                port: 51234,
                token: "token".to_owned(),
                region: None,
                rso_platform_id: None,
            },
        };
        store_lcu_connection(Some(&client));
        assert!(matches!(
            cached_lcu_lookup(),
            CachedLcuLookup::Fresh(Some(ref connection)) if connection.port == 51234
        ));

        if let Ok(mut cache) = lcu_connection_cache().lock() {
            if let Some(cached) = cache.as_mut() {
                cached.validated_at = Instant::now() - LCU_CONNECTION_CACHE_TTL;
            }
        }
        assert!(matches!(
            cached_lcu_lookup(),
            CachedLcuLookup::Revalidate(ref active) if active.pid == 4242
        ));

        invalidate_lcu_connection();
        assert!(matches!(cached_lcu_lookup(), CachedLcuLookup::Miss));

        store_lcu_connection(None);
        assert!(matches!(cached_lcu_lookup(), CachedLcuLookup::Fresh(None)));
        invalidate_lcu_connection();
    }

    #[test]
    fn league_client_process_names_match_case_insensitively() {
        assert!(is_league_client_process_name(std::ffi::OsStr::new(
            "leagueclientux.exe"
        )));
        assert!(is_league_client_process_name(std::ffi::OsStr::new(
            "LeagueClient.exe"
        )));
        assert!(!is_league_client_process_name(std::ffi::OsStr::new(
            "League of Legends.exe"
        )));
    }

    #[test]
    fn player_asset_summary_maps_all_challenge_ids_and_keeps_missing_values_null() {
        let challenges = vec![
            serde_json::json!({ "challengeId": PLAYER_ASSET_CHAMPIONS_ID, "currentValue": 168 }),
            serde_json::json!({ "challengeId": PLAYER_ASSET_CHAMPION_SKINS_ID, "currentValue": 421 }),
            serde_json::json!({ "challengeId": PLAYER_ASSET_CHROMA_SKINS_ID, "currentValue": 87 }),
            serde_json::json!({ "challengeId": PLAYER_ASSET_WARD_SKINS_ID, "currentValue": 24 }),
            serde_json::json!({ "challengeId": PLAYER_ASSET_SUMMONER_ICONS_ID, "currentValue": 305 }),
        ];
        let summary = player_asset_summary_from_challenges("friend-puuid", &challenges);
        assert_eq!(summary.puuid, "friend-puuid");
        assert_eq!(summary.champions, Some(168));
        assert_eq!(summary.champion_skins, Some(421));
        assert_eq!(summary.chroma_skins, Some(87));
        assert_eq!(summary.ward_skins, Some(24));
        assert_eq!(summary.summoner_icons, Some(305));
        assert_eq!(summary.emotes, None);
    }

    #[test]
    fn player_asset_summary_accepts_sgp_id_field_for_other_players() {
        let challenges = vec![
            serde_json::json!({ "id": PLAYER_ASSET_CHAMPIONS_ID, "currentValue": 168 }),
            serde_json::json!({ "id": PLAYER_ASSET_CHAMPION_SKINS_ID, "currentValue": 421 }),
            serde_json::json!({ "id": PLAYER_ASSET_CHROMA_SKINS_ID, "currentValue": 87 }),
            serde_json::json!({ "id": PLAYER_ASSET_WARD_SKINS_ID, "currentValue": 24 }),
            serde_json::json!({ "id": PLAYER_ASSET_SUMMONER_ICONS_ID, "currentValue": 305 }),
            serde_json::json!({ "id": PLAYER_ASSET_EMOTES_ID, "currentValue": 144 }),
        ];
        let summary = player_asset_summary_from_challenges("other-player-puuid", &challenges);
        assert_eq!(summary.puuid, "other-player-puuid");
        assert_eq!(summary.champions, Some(168));
        assert_eq!(summary.champion_skins, Some(421));
        assert_eq!(summary.chroma_skins, Some(87));
        assert_eq!(summary.ward_skins, Some(24));
        assert_eq!(summary.summoner_icons, Some(305));
        assert_eq!(summary.emotes, Some(144));
    }

    #[test]
    fn player_asset_request_uses_challenges_endpoint_with_trailing_slash_and_target_puuid() {
        assert_eq!(
            sgp_player_asset_url("https://hn1-k8s-sgp.lol.qq.com:21019", "friend puuid"),
            "https://hn1-k8s-sgp.lol.qq.com:21019/challenges-client/v2/all-player-data/?puuid=friend%20puuid"
        );
    }

    #[test]
    fn player_asset_cache_key_isolated_by_sgp_server_and_never_rewrites_puuid() {
        assert_eq!(
            player_asset_cache_key("HN1", "friend-puuid"),
            "player-assets:HN1:friend-puuid"
        );
        assert_ne!(
            player_asset_cache_key("HN1", "friend-puuid"),
            player_asset_cache_key("TJ100", "friend-puuid")
        );
    }

    #[test]
    fn rejected_player_asset_request_is_not_reported_as_career_privacy() {
        let result = player_asset_result("friend-puuid", "HN1", "error", Some("REQUEST_REJECTED"));
        assert_eq!(result.status, "error");
        assert_eq!(result.error_code, Some("REQUEST_REJECTED"));
        assert_eq!(result.assets.puuid, "friend-puuid");
    }

    #[test]
    fn desktop_bridge_supports_normalized_snapshot_collection() {
        assert!(bridge_capabilities().can_collect_snapshots);
    }

    #[test]
    fn normalizes_career_privacy_without_treating_unknown_values_as_public() {
        assert_eq!(
            normalize_career_privacy(Some(" public ")),
            CareerPrivacy::Public
        );
        assert_eq!(
            normalize_career_privacy(Some("PRIVATE")),
            CareerPrivacy::Private
        );
        assert_eq!(
            normalize_career_privacy(Some("disabled")),
            CareerPrivacy::Unknown
        );
        assert_eq!(normalize_career_privacy(None), CareerPrivacy::Unknown);
    }

    #[test]
    fn lcu_and_sgp_summoner_adapters_return_the_same_privacy_status() {
        let lcu: LcuSummoner = serde_json::from_value(serde_json::json!({
            "puuid": "player-puuid",
            "gameName": "Player",
            "privacy": "PRIVATE"
        }))
        .expect("LCU summoner profile");
        let sgp = find_sgp_summoner_profile(
            &serde_json::json!([
                {
                    "puuid": "player-puuid",
                    "gameName": "Player",
                    "privacy": "PRIVATE"
                }
            ]),
            "player-puuid",
        )
        .expect("SGP summoner profile");

        assert_eq!(
            normalize_career_privacy(lcu.privacy.as_deref()),
            CareerPrivacy::Private
        );
        assert_eq!(sgp.privacy, CareerPrivacy::Private);
    }

    #[test]
    fn parses_lcu_connection_without_exposing_it_in_public_state() {
        let args = vec![
            OsString::from("LeagueClientUx.exe"),
            OsString::from("--app-port=54321"),
            OsString::from("--remoting-auth-token=secret-value"),
            OsString::from("--region=HN1"),
            OsString::from("--rso_platform_id=HN1"),
        ];

        assert_eq!(
            parse_lcu_connection(&args),
            Some(LcuConnection {
                protocol: "https".to_owned(),
                port: 54321,
                token: "secret-value".to_owned(),
                region: Some("HN1".to_owned()),
                rso_platform_id: Some("HN1".to_owned()),
            })
        );
    }

    #[test]
    fn rejects_incomplete_lcu_arguments() {
        let args = vec![OsString::from("--app-port=54321")];
        assert_eq!(parse_lcu_connection(&args), None);
    }

    #[test]
    fn parses_tencent_lcu_native_command_line() {
        let command_line = r#""F:\WeGameApps\英雄联盟\LeagueClient\LeagueClientUx.exe" --app-port=12620 --remoting-auth-token=secret-value --region=HN1 --rso_platform_id=HN1"#;
        assert_eq!(
            parse_lcu_command_line(command_line),
            Some(LcuConnection {
                protocol: "https".to_owned(),
                port: 12620,
                token: "secret-value".to_owned(),
                region: Some("HN1".to_owned()),
                rso_platform_id: Some("HN1".to_owned()),
            })
        );
    }

    #[test]
    fn parses_client_champion_metadata() {
        let champions: Vec<ChampionMetadata> = serde_json::from_value(serde_json::json!([
            {
                "id": 110,
                "name": "惩戒之箭",
                "alias": "Varus"
            },
            {
                "id": 62,
                "name": "齐天大圣",
                "alias": "MonkeyKing"
            }
        ]))
        .expect("champion metadata");

        assert_eq!(champions.len(), 2);
        assert_eq!(champions[0].name, "惩戒之箭");
        assert_eq!(champions[1].alias, "MonkeyKing");
    }

    #[test]
    fn normalizes_full_champion_mastery_entries() {
        let entries: Vec<ChampionMasteryEntry> = serde_json::from_value(serde_json::json!([
            {
                "championId": 64,
                "championLevel": 20,
                "championPoints": 120000,
                "championPointsSinceLastLevel": 25000,
                "championPointsUntilNextLevel": 5000,
                "tokensEarned": 2,
                "milestoneGrades": ["A", "S", "S+"],
                "highestGrade": "S+",
                "championSeasonMilestone": 3,
                "lastPlayTime": 1791321600000_i64
            },
            {
                "championId": 0,
                "championLevel": 10,
                "championPoints": 900000
            },
            {
                "championId": 517,
                "championLevel": 30,
                "championPoints": 120000
            },
            {
                "championId": 81,
                "championLevel": 12,
                "championPoints": 340000
            }
        ]))
        .expect("mastery entries");

        let entries = normalize_mastery_entries_all(entries);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].champion_id, 81);
        assert_eq!(entries[1].champion_id, 517);
        assert_eq!(entries[2].champion_id, 64);
        assert_eq!(entries[2].champion_points_since_last_level, Some(25000));
        assert_eq!(entries[2].champion_points_until_next_level, Some(5000));
        assert_eq!(entries[2].tokens_earned, Some(2));
        let serialized = serde_json::to_value(&entries[2]).expect("mastery serialization");
        assert_eq!(
            serialized["milestoneGrades"],
            serde_json::json!(["A", "S", "S+"])
        );
        assert_eq!(serialized["highestGrade"], "S+");
        assert_eq!(serialized["championSeasonMilestone"], 3);
        assert_eq!(serialized["lastPlayTime"], 1791321600000_i64);
        assert!(entries[0].milestone_grades.is_none());
    }

    #[test]
    fn normalizes_friend_profile_with_ranked_puuid() {
        let friend = serde_json::json!({
            "id": "chat-id",
            "puuid": "ranked-puuid",
            "gameName": "好友昵称",
            "gameTag": "12345",
            "icon": 29,
            "availability": "online",
            "gameStatus": "inGame"
        });
        let normalized = normalize_friend_profile(&friend).expect("friend profile");
        assert_eq!(normalized.id, "ranked-puuid");
        assert_eq!(normalized.game_name, "好友昵称");
        assert_eq!(normalized.tag_line.as_deref(), Some("12345"));
        assert_eq!(normalized.profile_icon_id, Some(29));
        assert_eq!(normalized.availability, "online");
    }

    #[test]
    fn skips_unresolvable_current_game_placeholders() {
        let friend_ids = HashSet::<&str>::new();
        let placeholder = serde_json::json!({
            "cellId": 5,
            "championId": 0
        });
        assert!(
            current_game_player_from_value(
                &placeholder,
                "TEAM-200",
                "enemy",
                0,
                "local-puuid",
                &friend_ids,
            )
            .is_none()
        );

        let resolvable = serde_json::json!({
            "cellId": 2,
            "summonerId": 123456
        });
        let player = current_game_player_from_value(
            &resolvable,
            "TEAM-200",
            "enemy",
            1,
            "local-puuid",
            &friend_ids,
        )
        .expect("summoner id placeholder can be resolved later");
        assert_eq!(player.puuid, "unknown-TEAM-200-1");
        assert_eq!(player.summoner_id, Some(123456));
    }

    #[test]
    fn validates_public_player_identifiers() {
        assert!(valid_public_identifier(
            "12345678-abcd-1234-ef00-1234567890ab"
        ));
        assert!(valid_public_identifier("tencent_player-id_123"));
        assert!(!valid_public_identifier(""));
        assert!(!valid_public_identifier("../../secret"));
        assert!(!valid_public_identifier("player?token=secret"));
    }

    #[test]
    fn validates_public_player_display_fields() {
        assert!(valid_display_field("小小段叫蛋", 64));
        assert!(valid_display_field("79178", 32));
        assert!(!valid_display_field("", 64));
        assert!(!valid_display_field("bad\nname", 64));
    }

    #[test]
    fn normalizes_current_player_match_only() {
        let game = serde_json::json!({
            "gameId": 123,
            "queueId": 420,
            "queueName": "5人排位赛",
            "queueDescription": "召唤师峡谷排位赛",
            "gameTypeConfigId": 1,
            "gameDuration": 1800,
            "gameCreation": 1700000000000_i64,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "当前玩家"}},
                {"participantId": 2, "player": {"puuid": "other", "gameName": "对方玩家"}},
                {"participantId": 3, "player": {"puuid": "ally", "gameName": "队友"}}
            ],
            "participants": [
                {"participantId": 1, "teamId": 100, "championId": 103, "stats": {
                    "win": true, "kills": 10, "deaths": 2, "assists": 8,
                    "item0": 6655, "item1": 3020, "totalMinionsKilled": 180,
                    "neutralMinionsKilled": 12, "totalDamageDealtToChampions": 24500,
                    "goldEarned": 13200, "visionScore": 24,
                    "perk0": 8112, "perk1": 8126, "perkPrimaryStyle": 8100,
                    "perkSubStyle": 8200
                }},
                {"participantId": 2, "teamId": 200, "championId": 1, "stats": {
                    "win": false, "kills": 1, "deaths": 10, "assists": 2
                }},
                {"participantId": 3, "teamId": 100, "championId": 2, "stats": {
                    "win": true, "kills": 5, "deaths": 4, "assists": 3,
                    "totalDamageDealtToChampions": 10500
                }}
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.queue_name.as_deref(), Some("5人排位赛"));
        assert_eq!(
            normalized.queue_description.as_deref(),
            Some("召唤师峡谷排位赛")
        );
        assert_eq!(normalized.queue_category, Some("ranked"));
        assert_eq!(normalized.queue_ranked, Some(true));
        assert_eq!(normalized.queue_source, Some("lcu"));
        assert_eq!(normalized.champion_id, 103);
        assert_eq!(normalized.kills, 10);
        assert_eq!(normalized.item_ids, vec![6655, 3020]);
        assert_eq!(normalized.creep_score, 192);
        assert_eq!(normalized.damage_to_champions, 24500);
        assert_eq!(normalized.perk_ids, vec![8112, 8126]);
        assert_eq!(normalized.primary_style_id, 8100);
        assert_eq!(normalized.sub_style_id, 8200);
        assert_eq!(normalized.kill_participation, 100);
        assert_eq!(normalized.damage_share, 70);
        assert_eq!(normalized.ally_roster[0].game_name, "当前玩家");
        assert_eq!(normalized.ally_roster[0].puuid, "current");
        assert_eq!(normalized.enemy_roster[0].game_name, "对方玩家");
        assert_eq!(normalized.enemy_roster[0].puuid, "other");
        assert!(normalized.win);
    }

    #[test]
    fn utility_individual_position_corrects_bottom_team_position() {
        let game = serde_json::json!({
            "gameId": 124,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "辅助玩家"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 350,
                    "teamPosition": "BOTTOM",
                    "individualPosition": "UTILITY",
                    "stats": {
                        "win": true,
                        "kills": 1,
                        "deaths": 2,
                        "assists": 21
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "BOTTOM");
    }

    #[test]
    fn support_role_quest_reward_corrects_bottom_position() {
        let game = serde_json::json!({
            "gameId": 125,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "露露辅助"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 117,
                    "teamPosition": "BOTTOM",
                    "stats": {
                        "win": true,
                        "kills": 1,
                        "deaths": 3,
                        "assists": 18,
                        "item0": 1208
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "BOTTOM");
        assert_eq!(normalized.item_ids, vec![1208]);
        assert_eq!(
            normalized.ally_roster[0].team_position.as_deref(),
            Some("BOTTOM")
        );
    }

    #[test]
    fn role_quest_reward_corrects_polluted_roster_position() {
        let game = serde_json::json!({
            "gameId": 130,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "当前玩家"}},
                {"participantId": 2, "player": {"puuid": "ally-support", "gameName": "辅助队友"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 64,
                    "teamPosition": "JUNGLE",
                    "stats": {
                        "win": true,
                        "kills": 7,
                        "deaths": 2,
                        "assists": 9,
                        "item0": 1209
                    }
                },
                {
                    "participantId": 2,
                    "teamId": 100,
                    "championId": 412,
                    "teamPosition": "JUNGLE",
                    "stats": {
                        "win": true,
                        "kills": 1,
                        "deaths": 4,
                        "assists": 18,
                        "item0": 1208
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "JUNGLE");
        assert_eq!(
            normalized.ally_roster[1].team_position.as_deref(),
            Some("JUNGLE")
        );
    }

    #[test]
    fn bottom_role_quest_reward_stays_bottom_position() {
        let game = serde_json::json!({
            "gameId": 129,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "下路玩家"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 222,
                    "teamPosition": "BOTTOM",
                    "stats": {
                        "win": true,
                        "kills": 9,
                        "deaths": 3,
                        "assists": 8,
                        "item0": 1207
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "BOTTOM");
        assert_eq!(normalized.item_ids, vec![1207]);
    }

    #[test]
    fn normalizes_arena_augment_ids_from_supported_fields() {
        let game = serde_json::json!({
            "gameId": 128,
            "queueId": 1700,
            "mapId": 30,
            "gameMode": "CHERRY",
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "斗魂玩家"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 64,
                    "PlayerAugment1": 0,
                    "challenges": {
                        "playerAugment2": 221003
                    },
                    "stats": {
                        "win": true,
                        "kills": 8,
                        "deaths": 4,
                        "assists": 9,
                        "augment3": 221004
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.queue_category, Some("arena"));
        assert_eq!(normalized.augment_ids, vec![221003, 221004]);
    }

    #[test]
    fn explicit_support_position_is_not_overridden_by_bottom_reward() {
        let game = serde_json::json!({
            "gameId": 126,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "露露辅助"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 117,
                    "individualPosition": "UTILITY",
                    "stats": {
                        "win": true,
                        "kills": 1,
                        "deaths": 3,
                        "assists": 18,
                        "item0": 1207
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "");
        assert_eq!(normalized.item_ids, vec![1207]);
    }

    #[test]
    fn bottom_lane_duo_support_role_is_utility() {
        let game = serde_json::json!({
            "gameId": 127,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "辅助玩家"}}
            ],
            "participants": [
                {
                    "participantId": 1,
                    "teamId": 100,
                    "championId": 117,
                    "timeline": {
                        "lane": "BOTTOM",
                        "role": "DUO_SUPPORT"
                    },
                    "stats": {
                        "win": true,
                        "kills": 2,
                        "deaths": 4,
                        "assists": 16
                    }
                }
            ]
        });
        let normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "");
    }

    #[test]
    fn sgp_summary_metadata_restores_position_and_role_bound_item_for_lcu_detail() {
        let game = serde_json::json!({
            "gameId": 131,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current", "gameName": "当前玩家"}},
                {"participantId": 2, "player": {"puuid": "ally-support", "gameName": "辅助队友"}}
            ],
            "participants": [
                {"participantId": 1, "teamId": 100, "championId": 64, "stats": {
                    "win": true, "kills": 7, "deaths": 2, "assists": 9,
                    "item0": 6655, "item6": 3364
                }},
                {"participantId": 2, "teamId": 100, "championId": 412, "stats": {
                    "win": true, "kills": 1, "deaths": 4, "assists": 18
                }}
            ]
        });
        let mut normalized = normalize_match(&game, "current").expect("match");
        assert_eq!(normalized.team_position, "");

        let summary = serde_json::json!({
            "participants": [
                {"participantId": 1, "puuid": "current", "teamPosition": "JUG", "roleBoundItem": 1209},
                {"participantId": 2, "puuid": "ally-support", "teamPosition": "UTILITY", "roleBoundItem": 1208}
            ]
        });
        apply_sgp_recent_match_metadata(&mut normalized, &summary, "current");

        assert_eq!(normalized.team_position, "JUNGLE");
        assert_eq!(normalized.role_bound_item, 1209);
        assert_eq!(normalized.item_ids, vec![6655, 3364]);
        assert!(
            normalized
                .item_slots
                .iter()
                .any(|slot| slot.slot_index == 7 && slot.item_id == 1209)
        );
        assert_eq!(
            normalized.ally_roster[1].team_position.as_deref(),
            Some("UTILITY")
        );
    }

    #[test]
    fn sgp_detail_patches_lcu_game_participants() {
        let mut game = serde_json::json!({
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "current"}},
                {"participantId": 2, "player": {"puuid": "ally-support"}}
            ],
            "participants": [
                {"participantId": 1, "teamId": 100, "championId": 64, "stats": {"item6": 3364}},
                {"participantId": 2, "teamId": 100, "championId": 412, "stats": {}}
            ]
        });
        let sgp_detail = serde_json::json!({
            "participants": [
                {"participantId": 1, "puuid": "current", "teamPosition": "JUNGLE", "roleBoundItem": 1209},
                {"participantId": 2, "puuid": "ally-support", "teamPosition": "SUPPORT", "roleBoundItem": 1208}
            ],
            "frames": []
        });

        apply_sgp_participant_fields_to_game(&mut game, &sgp_detail);
        let participants = game
            .get("participants")
            .and_then(Value::as_array)
            .expect("participants");
        assert_eq!(
            string_field(&participants[0], "teamPosition").as_deref(),
            Some("JUNGLE")
        );
        assert_eq!(
            int_field(participants[0].get("stats").unwrap(), "roleBoundItem"),
            Some(1209)
        );
        assert_eq!(
            string_field(&participants[1], "teamPosition").as_deref(),
            Some("UTILITY")
        );
        assert_eq!(
            int_field(participants[1].get("stats").unwrap(), "roleBoundItem"),
            Some(1208)
        );
    }

    #[test]
    fn counts_inventory_entries_across_supported_response_shapes() {
        assert_eq!(
            count_inventory_entries(&serde_json::json!([{"id": 1}, {"id": 2}])),
            Some(2)
        );
        assert_eq!(
            count_inventory_entries(&serde_json::json!({"items": [{"id": 1}]})),
            Some(1)
        );
        assert_eq!(
            count_inventory_entries(&serde_json::json!({"total": 37})),
            Some(37)
        );
        assert_eq!(
            count_inventory_entries(&serde_json::json!([
                {"id": 1, "ownership": {"owned": true}},
                {"id": 2, "ownership": {"owned": false}},
                {"id": 3, "owned": true}
            ])),
            Some(2)
        );
        assert_eq!(premium_skin_count(197, Some(170)), Some(27));
        assert_eq!(premium_skin_count(25, None), None);
    }

    #[test]
    fn skips_match_when_current_puuid_is_absent() {
        let game = serde_json::json!({
            "gameId": 123,
            "participantIdentities": [
                {"participantId": 1, "player": {"puuid": "other"}}
            ],
            "participants": [
                {"participantId": 1, "championId": 103, "stats": {"win": true}}
            ]
        });
        assert!(normalize_match(&game, "current").is_none());
    }

    #[test]
    fn supports_direct_participant_puuid_without_using_other_players() {
        let game = serde_json::json!({
            "gameId": "direct-puuid-game",
            "participants": [
                {"puuid": "other", "championId": 1, "stats": {"kills": 20}},
                {"puuid": "current", "championId": 84, "stats": {
                    "win": true, "kills": 7, "deaths": 2, "assists": 5
                }}
            ]
        });
        let normalized = normalize_match(&game, "current").expect("current participant");
        assert_eq!(normalized.champion_id, 84);
        assert_eq!(normalized.kills, 7);
    }

    #[test]
    fn extracts_match_history_from_lcu_and_sgp_wrappers() {
        let nested = serde_json::json!({
            "games": {
                "gameCount": 2,
                "games": [{"gameId": 101}, {"gameId": 102}]
            }
        });
        let direct = serde_json::json!({
            "games": [{"gameId": 201}]
        });
        let encoded = serde_json::json!({
            "json": "{\"games\":{\"games\":[{\"gameId\":301}]}}"
        });

        assert_eq!(extract_history_games(&nested).expect("nested").len(), 2);
        assert_eq!(
            string_or_number_field(
                &extract_history_games(&direct).expect("direct")[0],
                "gameId"
            )
            .as_deref(),
            Some("201")
        );
        assert_eq!(
            string_or_number_field(
                &extract_history_games(&encoded).expect("encoded")[0],
                "gameId"
            )
            .as_deref(),
            Some("301")
        );
    }

    #[test]
    fn maps_complete_sgp_ranked_records_without_inventing_losses() {
        let ranked: SgpRankedStats = serde_json::from_value(serde_json::json!({
            "queues": [
                {
                    "queueType": "RANKED_SOLO_5x5",
                    "tier": "DIAMOND",
                    "rank": "I",
                    "leaguePoints": 9,
                    "wins": 197,
                    "losses": 174,
                    "previousSeasonEndTier": "PLATINUM",
                    "previousSeasonEndDivision": "II",
                    "previousSeasonEndLeaguePoints": 58,
                    "previousSeasonHighestTier": "DIAMOND",
                    "previousSeasonHighestDivision": "IV",
                    "previousSeasonHighestLeaguePoints": 4,
                    "highestTier": "MASTER",
                    "highestDivision": "0",
                    "highestLeaguePoints": 120
                },
                {
                    "queueType": "RANKED_FLEX_SR",
                    "tier": "GOLD",
                    "rank": "I",
                    "leaguePoints": 50,
                    "wins": 12
                }
            ]
        }))
        .expect("SGP ranked stats");

        let entries = map_sgp_ranked_queues(ranked.queues);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].wins, 197);
        assert_eq!(entries[0].losses, 174);
        assert_eq!(entries[0].source, "sgp");
        assert_eq!(entries[0].previous_season_end_tier.as_deref(), Some("PLATINUM"));
        assert_eq!(entries[0].previous_season_highest_division.as_deref(), Some("IV"));
        assert_eq!(entries[0].highest_tier.as_deref(), Some("MASTER"));
    }

    #[test]
    fn rejects_incomplete_lcu_ranked_records_instead_of_defaulting_to_zero() {
        let ranked: LcuRankedStats = serde_json::from_value(serde_json::json!({
            "queues": [
                {
                    "queueType": "RANKED_SOLO_5x5",
                    "tier": "EMERALD",
                    "division": "II",
                    "leaguePoints": 44,
                    "wins": 52
                },
                {
                    "queueType": "RANKED_FLEX_SR",
                    "tier": "PLATINUM",
                    "division": "IV",
                    "leaguePoints": 12,
                    "wins": 31,
                    "losses": 27
                }
            ]
        }))
        .expect("LCU ranked stats");

        let entries = map_lcu_ranked_queues(ranked.queues);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].queue, "RANKED_FLEX_SR");
        assert_eq!(entries[0].losses, 27);
    }

    #[test]
    fn marks_systemic_zero_losses_as_unavailable_for_friend_rankings() {
        let mut entries: Vec<FriendRankingEntry> = (0..6)
            .map(|index| FriendRankingEntry {
                summoner_level: None,
                id: format!("friend-{index}"),
                game_name: format!("Friend {index}"),
                tag_line: None,
                profile_icon_id: None,
                region: None,
                platform_id: None,
                availability: "offline".to_owned(),
                game_status: String::new(),
                is_current_user: false,
                privacy: CareerPrivacy::Unknown,
                privacy_source: None,
                ranked: vec![FriendRankedEntry {
                    queue: "RANKED_SOLO_5x5".to_owned(),
                    tier: "GOLD".to_owned(),
                    division: "I".to_owned(),
                    league_points: 25,
                    wins: 20 + index,
                    losses: Some(if index == 5 { 18 } else { 0 }),
                }],
                ranked_status: None,
                match_history_available: None,
                assets: None,
                champion_mastery: None,
                hero_ranking_candidates: None,
                hero_ranking: None,
            })
            .collect();

        mark_systemic_missing_losses(&mut entries);
        assert!(
            entries[..5]
                .iter()
                .all(|friend| friend.ranked[0].losses.is_none())
        );
        assert_eq!(entries[5].ranked[0].losses, Some(18));
    }

    #[test]
    fn preserves_isolated_undefeated_friend_records() {
        let mut entries: Vec<FriendRankingEntry> = (0..6)
            .map(|index| FriendRankingEntry {
                summoner_level: None,
                id: format!("friend-{index}"),
                game_name: format!("Friend {index}"),
                tag_line: None,
                profile_icon_id: None,
                region: None,
                platform_id: None,
                availability: "offline".to_owned(),
                game_status: String::new(),
                is_current_user: false,
                privacy: CareerPrivacy::Unknown,
                privacy_source: None,
                ranked: vec![FriendRankedEntry {
                    queue: "RANKED_SOLO_5x5".to_owned(),
                    tier: "GOLD".to_owned(),
                    division: "I".to_owned(),
                    league_points: 25,
                    wins: 5 + index,
                    losses: Some(if index == 0 { 0 } else { 10 + index }),
                }],
                ranked_status: None,
                match_history_available: None,
                assets: None,
                champion_mastery: None,
                hero_ranking_candidates: None,
                hero_ranking: None,
            })
            .collect();

        mark_systemic_missing_losses(&mut entries);
        assert_eq!(entries[0].ranked[0].losses, Some(0));
    }

    #[test]
    fn parses_standard_lockfile_without_serializing_credentials() {
        assert_eq!(
            parse_lcu_lockfile("LeagueClient:1234:54321:local-secret:https"),
            Some(LcuConnection {
                protocol: "https".to_owned(),
                port: 54321,
                token: "local-secret".to_owned(),
                region: None,
                rso_platform_id: None,
            })
        );
    }

    #[test]
    fn parses_wegame_default_icon_registry_path() {
        assert_eq!(
            parse_default_icon_path(r#""C:\Program Files (x86)\Tencent\WeGame\wegame.exe",0"#).as_deref(),
            Some(r"C:\Program Files (x86)\Tencent\WeGame\wegame.exe")
        );
        assert_eq!(
            parse_default_icon_path(r"C:\Tencent\WeGame\wegame.exe,0").as_deref(),
            Some(r"C:\Tencent\WeGame\wegame.exe")
        );
    }

    #[test]
    fn fixed_drive_mask_includes_only_assigned_drive_letters() {
        let drive_mask = (1_u32 << 2) | (1_u32 << 5) | (1_u32 << 25);
        assert_eq!(fixed_drive_letters(drive_mask), vec!['C', 'F', 'Z']);
        assert!(fixed_drive_letters(0).is_empty());
    }

    #[test]
    fn registered_league_installation_skips_slow_drive_search() {
        let registered = vec![PathBuf::from(r"F:\WeGameApps\英雄联盟")];
        assert_eq!(
            prefer_registered_install_roots(registered.clone(), true, || panic!("disk scan must not run")),
            registered
        );
        assert_eq!(
            prefer_registered_install_roots(Vec::new(), false, || registered.clone()),
            registered
        );
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "requires TCLS, WeGame, and Riot Client installed on this workstation"]
    fn discovers_local_installed_clients_without_waiting_for_slow_drives() {
        let registry_root = query_registry_string(r"HKCU\Software\Tencent\LOL", "InstallPath")
            .map(PathBuf::from);
        eprintln!("registry_root_exists={}", registry_root.as_ref().is_some_and(|path| path.is_dir()));
        let registry_roots = unique_existing_dirs(registry_root.into_iter());
        eprintln!("registered_tcls={}", find_tcls_in_roots(&registry_roots).is_some());
        eprintln!("registered_wegame={}", find_wegame_in_roots(&registry_roots).is_some());
        eprintln!("riot={}", find_riot_client().is_some());
        let started = Instant::now();
        let paths = detect_client_installation_paths();
        assert!(started.elapsed() < Duration::from_secs(5));
        assert!(paths.tcls.is_some());
        assert!(paths.wegame.is_some());
        assert!(paths.riot_client.is_some());
    }

    #[test]
    fn reads_riot_client_installs_candidates() {
        let installs = RiotClientInstalls {
            associated_client: HashMap::from([(
                r"C:\Riot Games\League of Legends".to_owned(),
                r"C:\Riot Games\Riot Client\RiotClientServices.exe".to_owned(),
            )]),
            rc_default: Some(r"D:\Riot Games\Riot Client".to_owned()),
            rc_live: None,
        };
        let candidates = riot_client_paths_from_installs(&installs);
        assert!(candidates.contains(&PathBuf::from(
            r"C:\Riot Games\Riot Client\RiotClientServices.exe"
        )));
        assert!(candidates.contains(&PathBuf::from(
            r"D:\Riot Games\Riot Client\RiotClientServices.exe"
        )));
    }

    #[test]
    fn builds_windows_shell_launch_args_with_working_directory() {
        let args = windows_shell_launch_args(
            Path::new(r"F:\WeGameApps\英雄联盟\WeGameLauncher\launcher.exe"),
            &[],
        );
        assert_eq!(args[0], OsString::from("/C"));
        assert_eq!(args[1], OsString::from("start"));
        assert_eq!(args[2], OsString::new());
        assert_eq!(args[3], OsString::from("/D"));
        assert_eq!(
            args[4],
            OsString::from(r"F:\WeGameApps\英雄联盟\WeGameLauncher")
        );
        assert_eq!(
            args[5],
            OsString::from(r"F:\WeGameApps\英雄联盟\WeGameLauncher\launcher.exe")
        );
    }

    #[test]
    fn preserves_riot_launch_arguments_for_shell_launch() {
        let args = windows_shell_launch_args(
            Path::new(r"C:\Riot Games\Riot Client\RiotClientServices.exe"),
            &[
                "--launch-product=league_of_legends",
                "--launch-patchline=live",
            ],
        );
        assert_eq!(
            args.last(),
            Some(&OsString::from("--launch-patchline=live"))
        );
        assert!(args.contains(&OsString::from("--launch-product=league_of_legends")));
    }

    #[test]
    fn rejects_malformed_or_unsupported_lockfiles() {
        assert!(parse_lcu_lockfile("LeagueClient:pid:54321:secret:https").is_none());
        assert!(parse_lcu_lockfile("LeagueClient:1234:54321:secret:ftp").is_none());
        assert!(parse_lcu_lockfile("LeagueClient:1234:54321::https").is_none());
    }

    #[test]
    fn normalizes_known_gameflow_phases() {
        assert_eq!(normalize_phase("Lobby"), "lobby");
        assert_eq!(normalize_phase("ChampSelect"), "champ-select");
        assert_eq!(normalize_phase("GameStart"), "game-start");
        assert_eq!(normalize_phase("InProgress"), "in-game");
        assert_eq!(normalize_phase("unknown"), "ready");
    }
}
