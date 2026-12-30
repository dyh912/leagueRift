type SgpDetailsEntry = std::sync::Arc<tokio::sync::Mutex<Option<(Instant, Value)>>>;
static SGP_DETAILS_CACHE: OnceLock<tokio::sync::Mutex<HashMap<String, SgpDetailsEntry>>> = OnceLock::new();

// 核心数据补全与时间线共用同一份 DETAILS 文档；按对局加锁，
// 使同一对局的两个并发命令仅发一次 SGP 请求，同时不同对局可并发执行。
async fn sgp_details_entry(key: String) -> SgpDetailsEntry {
    let mut cache = SGP_DETAILS_CACHE.get_or_init(|| tokio::sync::Mutex::new(HashMap::new())).lock().await;
    if let Some(entry) = cache.get(&key) { return entry.clone(); }
    if cache.len() >= 16 {
        let expired = cache.iter().find_map(|(key, entry)| entry.try_lock().ok().and_then(|value| value.as_ref().filter(|(time, _)| time.elapsed() > Duration::from_secs(120)).map(|_| key.clone())));
        let evict = expired.or_else(|| cache.iter().find(|(_, entry)| std::sync::Arc::strong_count(entry) == 1).map(|(key, _)| key.clone()));
        if let Some(key) = evict { cache.remove(&key); }
    }
    let entry = std::sync::Arc::new(tokio::sync::Mutex::new(None));
    cache.insert(key, entry.clone());
    entry
}
