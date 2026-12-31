use super::*;

const TTL: Duration = Duration::from_secs(45);
const MAX_WINDOWS: usize = 24;

#[derive(Clone)]
struct Window {
    games: Arc<Vec<Arc<Value>>>,
    requested: usize,
    received: Instant,
}

type WindowKey = (String, String, Option<String>);

#[derive(Default)]
struct Store {
    session: Option<String>,
    windows: HashMap<WindowKey, Window>,
}

static WINDOWS: OnceLock<tokio::sync::Mutex<Store>> = OnceLock::new();

// 只有带相同大区、同一玩家及队列标签的原生 SGP 请求才允许沿用索引。
// 回退到无标签 SGP 或 LCU 的结果不会写入此缓存。
pub(super) async fn read(
    client: &Client,
    connection: &LcuConnection,
    puuid: &str,
    count: usize,
    platform: Option<&str>,
    queue_tag: Option<&str>,
    force: bool,
) -> Result<Vec<Arc<Value>>, BridgeError> {
    let context = sgp_request_context_for_platform(client, connection, platform).await?;
    let tag = normalize_sgp_queue_tag(queue_tag);
    let key = (context.platform_id.clone(), puuid.to_owned(), tag.clone());
    let cache = WINDOWS.get_or_init(|| tokio::sync::Mutex::new(Store::default()));
    let previous = {
        let mut store = cache.lock().await;
        if store.session.as_deref() != Some(&context.connection_identity) {
            store.windows.clear();
            store.session = Some(context.connection_identity.clone());
        }
        store
            .windows
            .retain(|_, value| value.received.elapsed() < TTL);
        if force {
            store.windows.remove(&key);
        }
        store.windows.get(&key).cloned()
    };
    if let Some(window) = &previous {
        if window.requested >= count {
            return Ok(window.games.iter().take(count).cloned().collect());
        }
    }
    let query =
        |start, size| fetch_sgp_history_page(client, &context, puuid, start, size, tag.as_deref());
    let started = Instant::now();
    let games = if let Some(window) = previous.filter(|value| !value.games.is_empty()) {
        let offset = window.games.len() - 1;
        match query(offset, count - offset).await {
            Ok(tail) if fits_queue(&tail, tag.as_deref()) => match join_window(&window.games, tail)
            {
                Some(joined) => joined,
                None => query(0, count).await?,
            },
            _ => query(0, count).await?,
        }
    } else {
        query(0, count).await?
    };
    if !games.is_empty() && fits_queue(&games, tag.as_deref()) {
        let mut store = cache.lock().await;
        if store.session.as_deref() == Some(&context.connection_identity)
            && !store
                .windows
                .get(&key)
                .is_some_and(|current| current.received > started)
        {
            if store.windows.len() >= MAX_WINDOWS && !store.windows.contains_key(&key) {
                if let Some(oldest) = store
                    .windows
                    .iter()
                    .min_by_key(|(_, entry)| entry.received)
                    .map(|(key, _)| key.clone())
                {
                    store.windows.remove(&oldest);
                }
            }
            store.windows.insert(
                key,
                Window {
                    games: Arc::new(games.clone()),
                    requested: count,
                    received: started,
                },
            );
        }
    }
    Ok(games)
}

fn game_id(game: &Value) -> Option<String> {
    string_or_number_field(game, "gameId")
}

pub(super) fn join_window(prefix: &[Arc<Value>], tail: Vec<Arc<Value>>) -> Option<Vec<Arc<Value>>> {
    let anchor = game_id(prefix.last()?)?;
    if game_id(tail.first()?).as_deref() != Some(anchor.as_str()) {
        return None;
    }
    let mut seen = std::collections::HashSet::new();
    let mut result = Vec::with_capacity(prefix.len() + tail.len() - 1);
    for game in prefix.iter().cloned().chain(tail.into_iter().skip(1)) {
        if !seen.insert(game_id(&game)?) {
            return None;
        }
        result.push(game);
    }
    Some(result)
}

fn fits_queue(games: &[Arc<Value>], tag: Option<&str>) -> bool {
    let Some(tag) = tag else {
        return true;
    };
    let Some(queue) = tag
        .strip_prefix("q_")
        .and_then(|value| value.parse::<i64>().ok())
    else {
        return false;
    };
    games
        .iter()
        .all(|game| int_field(game, "queueId") == Some(queue))
}
