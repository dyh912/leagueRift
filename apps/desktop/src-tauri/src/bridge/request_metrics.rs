use serde::Serialize;
use std::{
    collections::VecDeque,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};

const MAX_SAMPLES: usize = 256;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsRequestMetric {
    source: &'static str,
    category: &'static str,
    duration_ms: u64,
    success: bool,
    status: Option<u16>,
    cache_hit: bool,
    deduped: bool,
    payload_bytes: Option<u64>,
    #[serde(skip)]
    at: Instant,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsRequestSnapshot {
    samples: Vec<DiagnosticsRequestMetric>,
    requests_last_60_seconds: usize,
}

static METRICS: OnceLock<Mutex<VecDeque<DiagnosticsRequestMetric>>> = OnceLock::new();

fn samples() -> &'static Mutex<VecDeque<DiagnosticsRequestMetric>> {
    METRICS.get_or_init(|| Mutex::new(VecDeque::with_capacity(MAX_SAMPLES)))
}

fn record(
    source: &'static str,
    category: &'static str,
    started: Instant,
    status: Option<u16>,
    payload_bytes: Option<u64>,
    cache_hit: bool,
) {
    let sample = DiagnosticsRequestMetric {
        source,
        category,
        duration_ms: started.elapsed().as_millis().min(u128::from(u64::MAX)) as u64,
        success: status.is_some_and(|code| (200..400).contains(&code)) || cache_hit,
        status,
        cache_hit,
        deduped: false,
        payload_bytes,
        at: Instant::now(),
    };
    if let Ok(mut entries) = samples().lock() {
        if entries.len() == MAX_SAMPLES {
            entries.pop_front();
        }
        entries.push_back(sample);
    }
}

pub(super) fn record_lcu(path: &str, started: Instant, status: Option<u16>, bytes: Option<u64>) {
    record("lcu", lcu_category(path), started, status, bytes, false);
}

pub(super) fn record_sgp(url: &str, started: Instant, status: Option<u16>, bytes: Option<u64>) {
    record("sgp", sgp_category(url), started, status, bytes, false);
}

pub(super) fn record_sgp_cache_hit(category: &'static str) {
    record("sgp", category, Instant::now(), None, None, true);
}

fn lcu_category(path: &str) -> &'static str {
    if path.starts_with("/lol-gameflow/") {
        "lcu.gameflow"
    } else if path.starts_with("/lol-champ-select/") {
        "lcu.champSelect"
    } else if path.contains("game-timelines") {
        "lcu.timeline"
    } else if path.starts_with("/lol-match-history/") {
        "lcu.matchHistory"
    } else {
        "lcu.other"
    }
}

fn sgp_category(url: &str) -> &'static str {
    if url.contains("/DETAILS") {
        "sgp.details"
    } else if url.contains("/SUMMARY") {
        "sgp.summary"
    } else if url.contains("current-game") {
        "sgp.currentGame"
    } else {
        "sgp.other"
    }
}

#[tauri::command]
pub fn get_request_diagnostics() -> DiagnosticsRequestSnapshot {
    let Ok(entries) = samples().lock() else {
        return DiagnosticsRequestSnapshot {
            samples: Vec::new(),
            requests_last_60_seconds: 0,
        };
    };
    let recent = entries
        .iter()
        .filter(|entry| entry.at.elapsed() <= Duration::from_secs(60))
        .count();
    DiagnosticsRequestSnapshot {
        samples: entries.iter().cloned().collect(),
        requests_last_60_seconds: recent,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn categories_drop_identifiers_and_query_strings() {
        assert_eq!(
            lcu_category("/lol-match-history/v1/game-timelines/secret?token=secret"),
            "lcu.timeline"
        );
        assert_eq!(
            sgp_category("https://example/123/DETAILS?authorization=secret"),
            "sgp.details"
        );
    }
}
