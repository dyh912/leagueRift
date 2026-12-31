// 通过 `leaguerift` URI 协议提供本地 LCU 游戏静态资源。
//
// 与 Akari 的 `akari://league-client/...` 协议类似，本模块直接代理到
// 运行中的游戏客户端，并额外维护有界内存字节缓存，同时合并
// 同一路径的并发请求：实时对局面板的多张卡片会同时请求
// 相同的装备与召唤师技能图标。

const LCU_ASSET_CACHE_MAX_BYTES: usize = 48 * 1024 * 1024;
const LCU_ASSET_CACHE_MAX_ENTRY_BYTES: usize = 4 * 1024 * 1024;

#[derive(Clone)]
struct CachedLcuAsset {
    content_type: String,
    body: std::sync::Arc<Vec<u8>>,
}

#[derive(Default)]
struct LcuAssetCache {
    identity: String,
    entries: HashMap<String, CachedLcuAsset>,
    order: std::collections::VecDeque<String>,
    bytes: usize,
    failures: HashMap<String, u16>,
}

impl LcuAssetCache {
    fn ensure_identity(&mut self, identity: &str) {
        if self.identity != identity {
            self.entries.clear();
            self.order.clear();
            self.bytes = 0;
            self.failures.clear();
            self.identity = identity.to_owned();
        }
    }

    fn get(&self, identity: &str, path: &str) -> Option<CachedLcuAsset> {
        (self.identity == identity)
            .then(|| self.entries.get(path).cloned())
            .flatten()
    }

    fn insert(&mut self, identity: &str, path: &str, asset: CachedLcuAsset) {
        let size = asset.body.len();
        if size > LCU_ASSET_CACHE_MAX_ENTRY_BYTES {
            return;
        }
        self.ensure_identity(identity);
        if let Some(previous) = self.entries.insert(path.to_owned(), asset) {
            self.bytes -= previous.body.len();
        } else {
            self.order.push_back(path.to_owned());
        }
        self.bytes += size;
        while self.bytes > LCU_ASSET_CACHE_MAX_BYTES {
            let Some(oldest) = self.order.pop_front() else {
                break;
            };
            if let Some(evicted) = self.entries.remove(&oldest) {
                self.bytes -= evicted.body.len();
            }
        }
    }
}

static LCU_ASSET_CACHE: OnceLock<Mutex<LcuAssetCache>> = OnceLock::new();
static LCU_ASSET_INFLIGHT: OnceLock<
    Mutex<HashMap<String, std::sync::Arc<tokio::sync::Mutex<()>>>>,
> = OnceLock::new();

static GAME_ASSET_DISK: OnceLock<crate::game_asset_disk::SharedGameAssetDiskCache> =
    OnceLock::new();
static ASSET_GAME_VERSION: OnceLock<tokio::sync::Mutex<(String, Option<String>, Instant)>> =
    OnceLock::new();
static CDRAGON_ASSET_CLIENT: OnceLock<Client> = OnceLock::new();

#[derive(Default)]
struct AssetCounters {
    memory_hit: std::sync::atomic::AtomicU64,
    disk_hit: std::sync::atomic::AtomicU64,
    lcu_hit: std::sync::atomic::AtomicU64,
    cdragon_hit: std::sync::atomic::AtomicU64,
    fallback_failure: std::sync::atomic::AtomicU64,
}
static ASSET_COUNTERS: OnceLock<AssetCounters> = OnceLock::new();
fn asset_counters() -> &'static AssetCounters {
    ASSET_COUNTERS.get_or_init(AssetCounters::default)
}
fn hit(counter: &std::sync::atomic::AtomicU64) {
    counter.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameAssetCacheMetrics {
    memory_hit: u64,
    disk_hit: u64,
    lcu_hit: u64,
    cdragon_hit: u64,
    fallback_failure: u64,
}

#[tauri::command]
pub fn game_asset_cache_metrics() -> GameAssetCacheMetrics {
    let metrics = asset_counters();
    let read =
        |counter: &std::sync::atomic::AtomicU64| counter.load(std::sync::atomic::Ordering::Relaxed);
    GameAssetCacheMetrics {
        memory_hit: read(&metrics.memory_hit),
        disk_hit: read(&metrics.disk_hit),
        lcu_hit: read(&metrics.lcu_hit),
        cdragon_hit: read(&metrics.cdragon_hit),
        fallback_failure: read(&metrics.fallback_failure),
    }
}

pub fn initialize_game_asset_disk_cache(root: PathBuf) {
    let disk = std::sync::Arc::new(Mutex::new(crate::game_asset_disk::GameAssetDiskCache::new(
        root,
    )));
    if GAME_ASSET_DISK.set(disk.clone()).is_ok() {
        tauri::async_runtime::spawn(async move {
            let _ = tokio::task::spawn_blocking(move || {
                if let Ok(cache) = disk.lock() {
                    let _ = cache.gc();
                }
            })
            .await;
        });
    }
}

#[tauri::command]
pub async fn clear_game_asset_cache() -> Result<(), String> {
    if let Some(disk) = GAME_ASSET_DISK.get().cloned() {
        tokio::task::spawn_blocking(move || {
            disk.lock()
                .map_err(|e| e.to_string())?
                .clear()
                .map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())??;
    }
    if let Ok(mut cache) = lcu_asset_cache().lock() {
        *cache = LcuAssetCache::default();
    }
    Ok(())
}

fn requested_asset_version(request: &str) -> Option<String> {
    let url = reqwest::Url::parse(&format!("http://localhost{request}")).ok()?;
    url.query_pairs()
        .find(|(key, value)| {
            key == "gameVersion" && crate::game_asset_disk::valid_game_version(value)
        })
        .map(|(_, value)| value.into_owned())
}

async fn current_asset_version(connection: &LcuConnection) -> Option<String> {
    let identity = connection_identity(connection);
    let cache = ASSET_GAME_VERSION
        .get_or_init(|| tokio::sync::Mutex::new((String::new(), None, Instant::now())));
    let mut cache = cache.lock().await;
    let ttl = if cache.1.is_some() {
        Duration::from_secs(60)
    } else {
        Duration::from_secs(5)
    };
    if cache.0 == identity && cache.2.elapsed() < ttl {
        return cache.1.clone();
    }
    let version = match lcu_client() {
        Ok(client) => lcu_get::<Value>(&client, connection, "/lol-patch/v1/game-version")
            .await
            .ok()
            .and_then(game_version_from_value),
        Err(_) => None,
    }
    .filter(|version| crate::game_asset_disk::valid_game_version(version));
    *cache = (identity, version.clone(), Instant::now());
    version
}

async fn disk_asset(version: &str, path: &str) -> (Option<CachedLcuAsset>, u64) {
    let Some(disk) = GAME_ASSET_DISK.get().cloned() else {
        return (None, 0);
    };
    let version = version.to_owned();
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || {
        let Ok(cache) = disk.lock() else {
            return (None, 0);
        };
        let asset = cache.read(&version, &path).map(|asset| CachedLcuAsset {
            content_type: asset.content_type,
            body: std::sync::Arc::new(asset.body),
        });
        (asset, cache.epoch)
    })
    .await
    .unwrap_or((None, 0))
}

fn save_disk_asset(version: &str, path: &str, epoch: u64, asset: &CachedLcuAsset) {
    let Some(disk) = GAME_ASSET_DISK.get().cloned() else {
        return;
    };
    let (version, path, asset) = (version.to_owned(), path.to_owned(), asset.clone());
    tokio::task::spawn_blocking(move || {
        if let Ok(cache) = disk.lock() {
            let _ = cache.write(
                epoch,
                &version,
                &path,
                &crate::game_asset_disk::DiskGameAsset {
                    content_type: asset.content_type,
                    body: asset.body.as_ref().clone(),
                },
            );
        }
    });
}

fn lcu_asset_cache() -> &'static Mutex<LcuAssetCache> {
    LCU_ASSET_CACHE.get_or_init(|| Mutex::new(LcuAssetCache::default()))
}

fn cached_lcu_asset(identity: &str, path: &str) -> Option<CachedLcuAsset> {
    lcu_asset_cache()
        .lock()
        .ok()
        .and_then(|cache| cache.get(identity, path))
}

fn cached_asset_failure(identity: &str, path: &str) -> Option<u16> {
    lcu_asset_cache().lock().ok().and_then(|cache| {
        (cache.identity == identity)
            .then(|| cache.failures.get(path).copied())
            .flatten()
    })
}

fn remember_asset_failure(identity: &str, path: &str, status: u16) {
    if !matches!(status, 400 | 403 | 404) {
        return;
    }
    if let Ok(mut cache) = lcu_asset_cache().lock() {
        cache.ensure_identity(identity);
        if cache.failures.len() >= 4096 {
            cache.failures.clear();
        }
        cache.failures.insert(path.to_owned(), status);
    }
}

fn lcu_asset_flight(key: &str) -> std::sync::Arc<tokio::sync::Mutex<()>> {
    let inflight = LCU_ASSET_INFLIGHT.get_or_init(|| Mutex::new(HashMap::new()));
    let mut inflight = inflight.lock().unwrap_or_else(|poison| poison.into_inner());
    inflight
        .entry(key.to_owned())
        .or_insert_with(|| std::sync::Arc::new(tokio::sync::Mutex::new(())))
        .clone()
}

fn finish_lcu_asset_flight(key: &str) {
    if let Some(inflight) = LCU_ASSET_INFLIGHT.get() {
        if let Ok(mut inflight) = inflight.lock() {
            if inflight
                .get(key)
                .is_some_and(|flight| std::sync::Arc::strong_count(flight) <= 2)
            {
                inflight.remove(key);
            }
        }
    }
}

fn normalize_lcu_asset_path(path: &str) -> Option<&str> {
    let path = path.split('?').next().unwrap_or_default();
    let path = path.strip_prefix("/lcu").unwrap_or(path);
    let allowed = path.starts_with("/lol-game-data/assets/")
        && !path.contains("..")
        && !path.contains('\\')
        && path.is_ascii();
    allowed.then_some(path)
}

pub async fn serve_lcu_asset(request: &str) -> tauri::http::Response<Vec<u8>> {
    let Some(path) = normalize_lcu_asset_path(request) else {
        return asset_error(403, "forbidden");
    };
    let connection = find_lcu_connection();
    let mut version = requested_asset_version(request);
    if version.is_none() {
        version = match connection.as_ref() {
            Some(connection) => current_asset_version(connection).await,
            None => match GAME_ASSET_DISK.get().cloned() {
                Some(disk) => tokio::task::spawn_blocking(move || {
                    disk.lock().ok().and_then(|cache| cache.latest_version())
                })
                .await
                .ok()
                .flatten(),
                None => None,
            },
        };
    }
    // 版本号作为持久化标识，令牌绝不落盘或进入指标统计。
    let identity = version.clone().unwrap_or_else(|| {
        connection
            .as_ref()
            .map(|connection| format!("volatile:{}", connection_identity(connection)))
            .unwrap_or_else(|| "unversioned-cdragon".to_owned())
    });
    if let Some(asset) = cached_lcu_asset(&identity, path) {
        hit(&asset_counters().memory_hit);
        return asset_ok(&asset);
    }
    let flight_key = format!("{identity}:{path}");
    if let Some(status) = cached_asset_failure(&identity, path) {
        return asset_error(status, "asset unavailable");
    }
    let flight = lcu_asset_flight(&flight_key);
    let _guard = flight.lock().await;
    // 期间针对同一路径的其他请求可能已经填充了缓存。
    if let Some(asset) = cached_lcu_asset(&identity, path) {
        hit(&asset_counters().memory_hit);
        finish_lcu_asset_flight(&flight_key);
        return asset_ok(&asset);
    }
    if let Some(status) = cached_asset_failure(&identity, path) {
        finish_lcu_asset_flight(&flight_key);
        return asset_error(status, "asset unavailable");
    }
    let (disk, epoch) = if let Some(version) = &version {
        disk_asset(version, path).await
    } else {
        (None, 0)
    };
    if let Some(asset) = disk {
        hit(&asset_counters().disk_hit);
        if let Ok(mut cache) = lcu_asset_cache().lock() {
            cache.insert(&identity, path, asset.clone());
        }
        finish_lcu_asset_flight(&flight_key);
        return asset_ok(&asset);
    }
    let mut lcu_failure = 503;
    if let Some(connection) = connection.as_ref() {
        // 不要将当前客户端返回的字节内容存到较旧请求版本的键下。
        let actual_version = current_asset_version(connection).await;
        if version.is_none() || actual_version.as_ref() == version.as_ref() {
            match fetch_lcu_asset(connection, path).await {
                Ok(asset) => {
                    hit(&asset_counters().lcu_hit);
                    cache_loaded_asset(&identity, version.as_deref(), path, epoch, &asset);
                    finish_lcu_asset_flight(&flight_key);
                    return asset_ok(&asset);
                }
                Err(status) => lcu_failure = status,
            }
        }
    }
    match fetch_cdragon_asset(version.as_deref(), path).await {
        Ok(asset) => {
            hit(&asset_counters().cdragon_hit);
            cache_loaded_asset(&identity, version.as_deref(), path, epoch, &asset);
            finish_lcu_asset_flight(&flight_key);
            asset_ok(&asset)
        }
        Err(status) => {
            hit(&asset_counters().fallback_failure);
            finish_lcu_asset_flight(&flight_key);
            let status = if lcu_failure >= 500 { 503 } else { status };
            remember_asset_failure(&identity, path, status);
            asset_error(status, "asset unavailable")
        }
    }
}

async fn fetch_lcu_asset(connection: &LcuConnection, path: &str) -> Result<CachedLcuAsset, u16> {
    let Ok(client) = lcu_client() else {
        return Err(503);
    };
    let url = format!(
        "{}://127.0.0.1:{}{path}",
        connection.protocol, connection.port
    );
    let Ok(response) = client
        .get(url)
        .basic_auth("riot", Some(&connection.token))
        .send()
        .await
    else {
        invalidate_lcu_connection();
        return Err(502);
    };
    if !response.status().is_success() {
        if matches!(response.status().as_u16(), 401 | 403) {
            invalidate_lcu_connection();
            return Err(503);
        }
        return Err(response.status().as_u16());
    }
    read_image_response(response).await
}

fn cache_loaded_asset(
    identity: &str,
    version: Option<&str>,
    path: &str,
    epoch: u64,
    asset: &CachedLcuAsset,
) {
    if let Ok(mut cache) = lcu_asset_cache().lock() {
        cache.insert(identity, path, asset.clone());
    }
    if let Some(version) = version {
        save_disk_asset(version, path, epoch, asset);
    }
}

fn cdragon_asset_url(version: Option<&str>, path: &str) -> String {
    let patch = version
        .filter(|v| crate::game_asset_disk::valid_game_version(v))
        .map(|v| v.split('.').take(2).collect::<Vec<_>>().join("."))
        .unwrap_or_else(|| "latest".to_owned());
    let relative = path
        .strip_prefix("/lol-game-data/assets/")
        .unwrap_or_default()
        .to_ascii_lowercase();
    format!(
        "https://raw.communitydragon.org/{patch}/plugins/rcp-be-lol-game-data/global/default/{relative}"
    )
}

async fn fetch_cdragon_asset(version: Option<&str>, path: &str) -> Result<CachedLcuAsset, u16> {
    let client = CDRAGON_ASSET_CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_secs(4))
            .build()
            .expect("valid image client")
    });
    let response = client
        .get(cdragon_asset_url(version, path))
        .send()
        .await
        .map_err(|_| 502u16)?;
    if !response.status().is_success() {
        return Err(response.status().as_u16());
    }
    read_image_response(response).await
}

fn sniff_image_content_type(body: &[u8]) -> Option<&'static str> {
    // 兼容部分 LCU 或网关未返回精确 image/* Content-Type 的头像与图标响应。
    if body.len() >= 3 && body[0] == 0xFF && body[1] == 0xD8 && body[2] == 0xFF {
        return Some("image/jpeg");
    }
    if body.len() >= 8 && body.starts_with(b"\x89PNG\r\n\x1A\n") {
        return Some("image/png");
    }
    if body.len() >= 12 && body.starts_with(b"RIFF") && &body[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if body.len() >= 6 && (body.starts_with(b"GIF87a") || body.starts_with(b"GIF89a")) {
        return Some("image/gif");
    }
    None
}

async fn read_image_response(mut response: reqwest::Response) -> Result<CachedLcuAsset, u16> {
    let header_content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .unwrap_or_default()
        .to_owned();
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| 502u16)? {
        if body.len() + chunk.len() > LCU_ASSET_CACHE_MAX_ENTRY_BYTES {
            return Err(413);
        }
        body.extend_from_slice(&chunk);
    }
    if body.is_empty() {
        return Err(502);
    }
    let content_type = if header_content_type.starts_with("image/") {
        header_content_type
    } else if let Some(detected) = sniff_image_content_type(&body) {
        detected.to_owned()
    } else {
        return Err(502);
    };
    Ok(CachedLcuAsset {
        content_type,
        body: std::sync::Arc::new(body),
    })
}

fn asset_ok(asset: &CachedLcuAsset) -> tauri::http::Response<Vec<u8>> {
    // URL 携带游戏版本号，未知版本绝不写入磁盘缓存。
    asset_response(
        200,
        &asset.content_type,
        "public, max-age=86400",
        asset.body.as_ref().clone(),
    )
}

fn asset_error(status: u16, message: &str) -> tauri::http::Response<Vec<u8>> {
    // 绝不允许 WebView 缓存失败响应，否则在客户端完成启动前
    // 请求的图标会在整个会话期间一直裂图。
    asset_response(
        status,
        "text/plain; charset=utf-8",
        "no-store",
        message.as_bytes().to_vec(),
    )
}

fn asset_response(
    status: u16,
    content_type: &str,
    cache_control: &str,
    body: Vec<u8>,
) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Cache-Control", cache_control)
        .header("Access-Control-Allow-Origin", "*")
        .header("Access-Control-Allow-Methods", "GET, HEAD")
        .body(body)
        .expect("LCU asset response must be valid")
}

#[cfg(test)]
mod lcu_asset_tests {
    use super::*;

    fn asset(size: usize) -> CachedLcuAsset {
        CachedLcuAsset {
            content_type: "image/png".to_owned(),
            body: std::sync::Arc::new(vec![0; size]),
        }
    }

    #[test]
    fn allows_only_game_data_asset_paths() {
        assert_eq!(
            normalize_lcu_asset_path("/lcu/lol-game-data/assets/ASSETS/Items/Icons2D/1001.png?x=1"),
            Some("/lol-game-data/assets/ASSETS/Items/Icons2D/1001.png")
        );
        assert_eq!(
            normalize_lcu_asset_path("/lol-game-data/assets/v1/item-icons/1001.png"),
            Some("/lol-game-data/assets/v1/item-icons/1001.png")
        );
        assert_eq!(
            normalize_lcu_asset_path("/lol-summoner/v1/current-summoner"),
            None
        );
        assert_eq!(
            normalize_lcu_asset_path("/lol-game-data/assets/../../secret"),
            None
        );
        assert_eq!(
            normalize_lcu_asset_path("/lol-game-data/assets/a\\b.png"),
            None
        );
    }

    #[test]
    fn asset_cache_evicts_oldest_entries_and_resets_on_new_client() {
        let mut cache = LcuAssetCache::default();
        let entry = LCU_ASSET_CACHE_MAX_ENTRY_BYTES;
        let capacity = LCU_ASSET_CACHE_MAX_BYTES / entry;
        for index in 0..=capacity {
            cache.insert("client-a", &format!("/p/{index}"), asset(entry));
        }
        assert!(cache.bytes <= LCU_ASSET_CACHE_MAX_BYTES);
        assert!(cache.get("client-a", "/p/0").is_none());
        assert!(cache.get("client-a", &format!("/p/{capacity}")).is_some());

        cache.insert("client-b", "/p/new", asset(16));
        assert!(cache.get("client-a", &format!("/p/{capacity}")).is_none());
        assert_eq!(cache.bytes, 16);
    }

    #[test]
    fn asset_cache_skips_oversized_entries() {
        let mut cache = LcuAssetCache::default();
        cache.insert(
            "client",
            "/huge",
            asset(LCU_ASSET_CACHE_MAX_ENTRY_BYTES + 1),
        );
        assert!(cache.get("client", "/huge").is_none());
    }

    #[test]
    fn resource_version_and_cdragon_path_are_normalized_independently() {
        assert_eq!(
            requested_asset_version(
                "/lcu/lol-game-data/assets/v1/item-icons/1.png?gameVersion=26.19.123"
            ),
            Some("26.19.123".into())
        );
        assert!(requested_asset_version("/lcu/a?gameVersion=../../secret").is_none());
        assert_eq!(
            cdragon_asset_url(
                Some("26.19.123"),
                "/lol-game-data/assets/ASSETS/Items/A.PNG"
            ),
            "https://raw.communitydragon.org/26.19/plugins/rcp-be-lol-game-data/global/default/assets/items/a.png"
        );
        assert_eq!(
            normalize_lcu_asset_path("/lcu/lol-game-data/assets/v1/profile-icons/4567.jpg"),
            Some("/lol-game-data/assets/v1/profile-icons/4567.jpg")
        );
        assert_eq!(
            sniff_image_content_type(&[0xFF, 0xD8, 0xFF, 0xE0]),
            Some("image/jpeg")
        );
        assert_eq!(
            sniff_image_content_type(b"\x89PNG\r\n\x1A\n\x00"),
            Some("image/png")
        );
        assert_eq!(sniff_image_content_type(b"<html>error</html>"), None);
    }

    #[tokio::test]
    async fn disk_hit_needs_no_lcu_request_and_refills_memory() {
        let root = std::env::temp_dir().join(format!(
            "leaguerift-assets-service-test-{}",
            uuid::Uuid::new_v4()
        ));
        let disk = std::sync::Arc::new(Mutex::new(
            crate::game_asset_disk::GameAssetDiskCache::new(root),
        ));
        GAME_ASSET_DISK
            .set(disk.clone())
            .ok()
            .expect("isolated asset service cache");
        let path = "/lol-game-data/assets/v1/champion-icons/987654.png";
        disk.lock()
            .unwrap()
            .write(
                0,
                "26.19",
                path,
                &crate::game_asset_disk::DiskGameAsset {
                    content_type: "image/png".into(),
                    body: vec![1, 2, 3],
                },
            )
            .unwrap();
        let before = game_asset_cache_metrics();
        let response = serve_lcu_asset(&format!("{path}?gameVersion=26.19")).await;
        assert_eq!(response.status(), 200);
        assert_eq!(response.body(), &vec![1, 2, 3]);
        assert!(cached_lcu_asset("26.19", path).is_some());
        assert_eq!(game_asset_cache_metrics().lcu_hit, before.lcu_hit);
        assert_eq!(game_asset_cache_metrics().disk_hit, before.disk_hit + 1);
        let second = serve_lcu_asset(&format!("{path}?gameVersion=26.19")).await;
        assert_eq!(second.body(), &vec![1, 2, 3]);
        assert_eq!(game_asset_cache_metrics().memory_hit, before.memory_hit + 1);
        remember_asset_failure("26.19", "/failed", 503);
        assert!(cached_asset_failure("26.19", "/failed").is_none());
        remember_asset_failure("26.19", "/failed", 404);
        assert_eq!(cached_asset_failure("26.19", "/failed"), Some(404));
        assert!(cached_asset_failure("26.18", "/failed").is_none());
        clear_game_asset_cache().await.unwrap();
        assert!(cached_asset_failure("26.19", "/failed").is_none());
        assert!(disk.lock().unwrap().read("26.19", path).is_none());
    }
}
