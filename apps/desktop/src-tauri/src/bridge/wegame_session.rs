use std::{
    collections::BTreeMap,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
};

const WEGAME_SESSION_BROKER_ADDRESS: &str = "127.0.0.1:8791";
const WEGAME_SESSION_TTL: Duration = Duration::from_secs(15 * 60);
const MAX_BROKER_BODY_BYTES: usize = 16 * 1024;

#[derive(Clone, Default)]
pub struct WeGameSessionState {
    inner: Arc<Mutex<Option<WeGameSession>>>,
    stop: Arc<AtomicBool>,
    broker_ready: Arc<AtomicBool>,
}

#[derive(Clone)]
pub struct WeGameSessionSnapshot {
    pub cookie: Option<String>,
    pub authorization: Option<String>,
    pub user_agent: Option<String>,
}

#[derive(Clone)]
struct WeGameSession {
    cookie: Option<String>,
    authorization: Option<String>,
    user_agent: Option<String>,
    refreshed_at: Instant,
}

#[derive(Deserialize)]
struct WeGameSessionHandoff {
    cookie: Option<String>,
    authorization: Option<String>,
    user_agent: Option<String>,
    #[serde(default)]
    set_cookie: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeGameSessionStatus {
    pub(crate) available: bool,
    pub(crate) broker_ready: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) age_seconds: Option<u64>,
}

impl WeGameSessionState {
    pub fn start() -> Self {
        let state = Self::default();
        let listener = TcpListener::bind(WEGAME_SESSION_BROKER_ADDRESS).ok();
        if let Some(listener) = listener {
            state.broker_ready.store(true, Ordering::Release);
            let _ = listener.set_nonblocking(true);
            let inner = Arc::clone(&state.inner);
            let stop = Arc::clone(&state.stop);
            thread::spawn(move || run_broker(listener, inner, stop));
        }
        state
    }

    pub fn stop(&self) {
        self.stop.store(true, Ordering::Release);
        self.broker_ready.store(false, Ordering::Release);
        if let Ok(mut value) = self.inner.lock() {
            *value = None;
        }
    }

    pub fn snapshot(&self) -> Option<WeGameSessionSnapshot> {
        let mut value = self.inner.lock().ok()?;
        let session = value.as_mut()?;
        if session.refreshed_at.elapsed() > WEGAME_SESSION_TTL {
            session.cookie = None;
            session.authorization = None;
            session.user_agent = None;
            return None;
        }
        if session.cookie.is_none() && session.authorization.is_none() {
            return None;
        }
        Some(WeGameSessionSnapshot {
            cookie: session.cookie.clone(),
            authorization: session.authorization.clone(),
            user_agent: session.user_agent.clone(),
        })
    }

    pub(crate) fn invalidate(&self) {
        if let Ok(mut value) = self.inner.lock() {
            if let Some(session) = value.as_mut() {
                session.cookie = None;
                session.authorization = None;
                session.user_agent = None;
            }
        }
    }

    pub fn status(&self) -> WeGameSessionStatus {
        // 在生成安全诊断视图前先丢弃已过期的凭据。
        let _ = self.snapshot();
        let (available, age_seconds) = self
            .inner
            .lock()
            .ok()
            .and_then(|value| value.clone())
            .map(|session| {
                let age = session.refreshed_at.elapsed();
                (
                    age <= WEGAME_SESSION_TTL
                        && (session.cookie.is_some() || session.authorization.is_some()),
                    Some(age.as_secs()),
                )
            })
            .unwrap_or((false, None));
        WeGameSessionStatus {
            available,
            broker_ready: self.broker_ready.load(Ordering::Acquire),
            age_seconds,
        }
    }

    #[cfg(test)]
    fn fixture_session() -> Self {
        let state = Self::default();
        *state.inner.lock().unwrap() = Some(WeGameSession {
            cookie: Some("fixture=test".to_owned()),
            authorization: None,
            user_agent: None,
            refreshed_at: Instant::now(),
        });
        state
    }
}

fn run_broker(
    listener: TcpListener,
    inner: Arc<Mutex<Option<WeGameSession>>>,
    stop: Arc<AtomicBool>,
) {
    while !stop.load(Ordering::Acquire) {
        match listener.accept() {
            Ok((mut stream, _)) => handle_connection(&mut stream, &inner),
            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(50));
            }
            Err(_) => break,
        }
    }
}

fn handle_connection(stream: &mut TcpStream, inner: &Arc<Mutex<Option<WeGameSession>>>) {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
    let Ok(body) = read_http_body(stream) else {
        write_response(stream, 400, "bad request");
        return;
    };
    let Ok(handoff) = serde_json::from_slice::<WeGameSessionHandoff>(&body) else {
        write_response(stream, 400, "invalid session handoff");
        return;
    };
    if handoff.cookie.as_deref().unwrap_or_default().is_empty()
        && handoff
            .authorization
            .as_deref()
            .unwrap_or_default()
            .is_empty()
        && handoff.set_cookie.is_empty()
    {
        write_response(stream, 400, "empty session handoff");
        return;
    }
    if let Ok(mut value) = inner.lock() {
        let previous = value.take();
        let cookie = merge_cookie_headers(
            previous
                .as_ref()
                .and_then(|session| session.cookie.as_deref()),
            handoff.cookie.as_deref(),
            &handoff.set_cookie,
        );
        *value = Some(WeGameSession {
            cookie,
            authorization: handoff.authorization.or_else(|| {
                previous
                    .as_ref()
                    .and_then(|session| session.authorization.clone())
            }),
            user_agent: handoff.user_agent.or_else(|| {
                previous
                    .as_ref()
                    .and_then(|session| session.user_agent.clone())
            }),
            refreshed_at: Instant::now(),
        });
    }
    write_response(stream, 204, "");
}

fn read_http_body(stream: &mut TcpStream) -> Result<Vec<u8>, ()> {
    let mut bytes = Vec::with_capacity(2048);
    let mut chunk = [0u8; 2048];
    let header_end = loop {
        let count = stream.read(&mut chunk).map_err(|_| ())?;
        if count == 0 {
            return Err(());
        }
        bytes.extend_from_slice(&chunk[..count]);
        if bytes.len() > MAX_BROKER_BODY_BYTES {
            return Err(());
        }
        if let Some(position) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
            break position + 4;
        }
    };
    let headers = String::from_utf8_lossy(&bytes[..header_end]);
    let content_length = headers
        .lines()
        .find_map(|line| {
            line.split_once(':')
                .filter(|(key, _)| key.eq_ignore_ascii_case("content-length"))
        })
        .and_then(|(_, value)| value.trim().parse::<usize>().ok())
        .ok_or(())?;
    if content_length > MAX_BROKER_BODY_BYTES {
        return Err(());
    }
    while bytes.len() < header_end + content_length {
        let count = stream.read(&mut chunk).map_err(|_| ())?;
        if count == 0 {
            return Err(());
        }
        bytes.extend_from_slice(&chunk[..count]);
        if bytes.len() > header_end + content_length {
            return Err(());
        }
    }
    Ok(bytes[header_end..header_end + content_length].to_vec())
}

fn write_response(stream: &mut TcpStream, status: u16, body: &str) {
    let reason = match status {
        204 => "No Content",
        400 => "Bad Request",
        _ => "OK",
    };
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
}

fn merge_cookie_headers(
    previous: Option<&str>,
    request_cookie: Option<&str>,
    set_cookie: &[String],
) -> Option<String> {
    let mut jar = BTreeMap::<String, String>::new();
    for header in [previous, request_cookie].into_iter().flatten() {
        for pair in header.split(';') {
            let Some((name, value)) = pair.trim().split_once('=') else {
                continue;
            };
            if !name.trim().is_empty() {
                jar.insert(name.trim().to_owned(), value.trim().to_owned());
            }
        }
    }
    for header in set_cookie {
        let Some(pair) = header.split(';').next() else {
            continue;
        };
        let Some((name, value)) = pair.trim().split_once('=') else {
            continue;
        };
        if !name.trim().is_empty() {
            if value.trim().is_empty() {
                jar.remove(name.trim());
            } else {
                jar.insert(name.trim().to_owned(), value.trim().to_owned());
            }
        }
    }
    (!jar.is_empty()).then(|| {
        jar.into_iter()
            .map(|(name, value)| format!("{name}={value}"))
            .collect::<Vec<_>>()
            .join("; ")
    })
}

#[cfg(test)]
mod wegame_session_tests {
    use super::*;

    #[test]
    fn merges_request_and_set_cookie_without_attributes() {
        let result = merge_cookie_headers(
            Some("sid=old; theme=dark"),
            Some("sid=current; lang=zh"),
            &[
                "sid=rotated; Path=/".to_owned(),
                "theme=; Max-Age=0".to_owned(),
            ],
        );
        assert_eq!(result.as_deref(), Some("lang=zh; sid=rotated"));
    }

    #[test]
    fn empty_session_headers_are_not_stored_as_cookie() {
        assert_eq!(merge_cookie_headers(None, None, &[]), None);
    }

    #[test]
    fn status_exposes_only_safe_fields_and_invalidation_clears_credentials() {
        let state = WeGameSessionState::fixture_session();
        let value = serde_json::to_value(state.status()).unwrap();
        assert_eq!(value.as_object().unwrap().len(), 3);
        assert_eq!(value["available"], true);
        assert_eq!(value["brokerReady"], false);
        assert!(value["ageSeconds"].is_number());
        state.invalidate();
        assert!(!state.status().available);
        assert!(state.snapshot().is_none());
    }

    #[test]
    fn expired_session_has_age_without_retaining_headers() {
        let state = WeGameSessionState::fixture_session();
        state.inner.lock().unwrap().as_mut().unwrap().refreshed_at =
            Instant::now() - WEGAME_SESSION_TTL - Duration::from_secs(1);
        let status = state.status();
        assert!(!status.available);
        assert!(status.age_seconds.unwrap() > 900);
        let value = state.inner.lock().unwrap();
        assert!(value.as_ref().unwrap().cookie.is_none());
        assert!(value.as_ref().unwrap().authorization.is_none());
    }
}

#[tauri::command]
pub fn get_wegame_session_status(
    state: tauri::State<'_, WeGameSessionState>,
) -> WeGameSessionStatus {
    state.status()
}
