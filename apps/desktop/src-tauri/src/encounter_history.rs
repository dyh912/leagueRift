use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use std::{fs, path::Path, sync::Mutex};

#[path = "encounter_history/removal.rs"]
mod removal;

const MAX_PAGE_SIZE: i64 = 40;
const RECENT_SUMMARY_SIZE: i64 = 40;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterParticipantInput {
    pub puuid: String,
    pub team_id: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterGameInput {
    pub game_id: String,
    pub self_puuid: String,
    pub region: String,
    pub platform_id: String,
    pub queue_type: Option<String>,
    pub encountered_at: i64,
    pub participants: Vec<EncounterParticipantInput>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterGameflowInput {
    pub phase: String,
    pub game_id: Option<String>,
    pub self_puuid: String,
    pub region: String,
    pub platform_id: String,
    pub queue_type: Option<String>,
    pub participants: Vec<EncounterParticipantInput>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounteredGameRecord {
    pub id: i64,
    pub game_id: String,
    pub target_puuid: String,
    pub self_puuid: String,
    pub region: String,
    pub platform_id: String,
    pub queue_type: Option<String>,
    pub encountered_at: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounteredPlayerRecord {
    pub target_puuid: String,
    pub self_puuid: String,
    pub region: String,
    pub platform_id: String,
    pub last_met_at: i64,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterPage {
    pub data: Vec<EncounteredGameRecord>,
    pub page: i64,
    pub page_size: i64,
    pub total: i64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterSummary {
    pub last_met_at: Option<i64>,
    pub total: i64,
    pub recent_games: Vec<EncounteredGameRecord>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterSyncResult {
    pub recorded_count: i64,
    pub snapshot_saved: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EncounterBackfillResult {
    pub status: String,
    pub inserted_count: i64,
}

pub struct EncounterDatabase {
    connection: Mutex<Connection>,
}

impl EncounterDatabase {
    pub fn open(app_data_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(app_data_dir).map_err(|error| error.to_string())?;
        let path = app_data_dir.join("leaguerift-encounters.sqlite3");
        let connection = Connection::open(path).map_err(|error| error.to_string())?;
        connection
            .execute_batch(include_str!("../migrations/0001_encounter_history.sql"))
            .map_err(|error| error.to_string())?;
        connection
            .execute_batch(include_str!("../migrations/0002_saved_players.sql"))
            .map_err(|error| error.to_string())?;
        connection
            .pragma_update(None, "journal_mode", "WAL")
            .map_err(|error| error.to_string())?;
        connection
            .pragma_update(None, "foreign_keys", "ON")
            .map_err(|error| error.to_string())?;
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    pub fn sync_gameflow(
        &self,
        input: EncounterGameflowInput,
    ) -> Result<EncounterSyncResult, String> {
        let phase = input.phase.trim().to_ascii_lowercase();
        let is_active = matches!(phase.as_str(), "in-game" | "game-start");
        let is_finished = matches!(
            phase.as_str(),
            "pre-end-of-game" | "end-of-game" | "preendofgame" | "endofgame"
        );
        if !is_active && !is_finished {
            return Ok(EncounterSyncResult {
                recorded_count: 0,
                snapshot_saved: false,
            });
        }

        let game_id = input
            .game_id
            .as_deref()
            .and_then(parse_game_id)
            .ok_or_else(|| "当前对局缺少有效 gameId".to_owned())?;
        let self_puuid = valid_puuid(&input.self_puuid)
            .then_some(input.self_puuid.clone())
            .ok_or_else(|| "当前玩家缺少有效 PUUID".to_owned())?;
        let participants = input
            .participants
            .iter()
            .filter(|participant| valid_puuid(&participant.puuid))
            .cloned()
            .collect::<Vec<_>>();
        if !participants
            .iter()
            .any(|participant| participant.puuid == self_puuid)
        {
            return Ok(EncounterSyncResult {
                recorded_count: 0,
                snapshot_saved: false,
            });
        }

        let mut connection = self.lock_connection()?;
        if is_active {
            connection
                .execute(
                    "INSERT INTO encounter_game_snapshots
                        (game_id, self_puuid, region, platform_id, queue_type, participants_json, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                     ON CONFLICT(game_id) DO UPDATE SET
                        self_puuid = excluded.self_puuid,
                        region = excluded.region,
                        platform_id = excluded.platform_id,
                        queue_type = excluded.queue_type,
                        participants_json = excluded.participants_json,
                        updated_at = excluded.updated_at",
                    params![
                        game_id,
                        self_puuid,
                        input.region,
                        input.platform_id,
                        input.queue_type,
                        serde_json::to_string(&participants).map_err(|error| error.to_string())?,
                        now_millis(),
                    ],
                )
                .map_err(|error| error.to_string())?;
            return Ok(EncounterSyncResult {
                recorded_count: 0,
                snapshot_saved: true,
            });
        }

        let fallback = connection
            .query_row(
                "SELECT self_puuid, region, platform_id, queue_type, participants_json
                 FROM encounter_game_snapshots WHERE game_id = ?1",
                params![game_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, Option<String>>(3)?,
                        row.get::<_, String>(4)?,
                    ))
                },
            )
            .optional()
            .map_err(|error| error.to_string())?;
        let (self_puuid, region, platform_id, queue_type, stored_json) =
            fallback.unwrap_or_else(|| {
                (
                    self_puuid.clone(),
                    input.region.clone(),
                    input.platform_id.clone(),
                    input.queue_type.clone(),
                    String::new(),
                )
            });
        let participants = if stored_json.is_empty() {
            participants
        } else {
            serde_json::from_str::<Vec<EncounterParticipantInput>>(&stored_json)
                .unwrap_or(participants)
        };
        let recorded_count = record_games_locked(
            &mut connection,
            &[EncounterGameInput {
                game_id: game_id.to_string(),
                self_puuid,
                region,
                platform_id,
                queue_type,
                encountered_at: now_millis(),
                participants,
            }],
        )?;
        connection
            .execute(
                "DELETE FROM encounter_game_snapshots WHERE game_id = ?1",
                params![game_id],
            )
            .map_err(|error| error.to_string())?;
        Ok(EncounterSyncResult {
            recorded_count,
            snapshot_saved: false,
        })
    }

    pub fn record_match_encounters(&self, inputs: &[EncounterGameInput]) -> Result<i64, String> {
        let mut connection = self.lock_connection()?;
        record_games_locked(&mut connection, inputs)
    }

    pub fn get_encountered_player(
        &self,
        self_puuid: &str,
        target_puuid: &str,
        region: Option<&str>,
        platform_id: Option<&str>,
    ) -> Result<Option<EncounteredPlayerRecord>, String> {
        let connection = self.lock_connection()?;
        connection
            .query_row(
                "SELECT target_puuid, self_puuid, region, platform_id, last_met_at, updated_at
                 FROM encountered_players
                 WHERE self_puuid = ?1 AND target_puuid = ?2
                   AND (?3 IS NULL OR region = ?3)
                   AND (?4 IS NULL OR platform_id = ?4)
                 ORDER BY last_met_at DESC
                 LIMIT 1",
                params![self_puuid, target_puuid, region, platform_id],
                |row| {
                    Ok(EncounteredPlayerRecord {
                        target_puuid: row.get(0)?,
                        self_puuid: row.get(1)?,
                        region: row.get(2)?,
                        platform_id: row.get(3)?,
                        last_met_at: row.get(4)?,
                        updated_at: row.get(5)?,
                    })
                },
            )
            .optional()
            .map_err(|error| error.to_string())
    }

    pub fn query_games(
        &self,
        self_puuid: &str,
        target_puuid: &str,
        page: i64,
        page_size: i64,
        queue_type: Option<&str>,
    ) -> Result<EncounterPage, String> {
        let page = page.max(1);
        let page_size = page_size.clamp(1, MAX_PAGE_SIZE);
        let offset = (page - 1) * page_size;
        let connection = self.lock_connection()?;
        let total = if let Some(queue_type) = queue_type.filter(|value| !value.trim().is_empty()) {
            connection
                .query_row(
                    "SELECT COUNT(*) FROM encountered_games
                     WHERE self_puuid = ?1 AND target_puuid = ?2 AND queue_type = ?3",
                    params![self_puuid, target_puuid, queue_type],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?
        } else {
            connection
                .query_row(
                    "SELECT COUNT(*) FROM encountered_games
                     WHERE self_puuid = ?1 AND target_puuid = ?2",
                    params![self_puuid, target_puuid],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?
        };
        let mut statement = connection
            .prepare(
                "SELECT id, game_id, target_puuid, self_puuid, region, platform_id, queue_type, encountered_at
                 FROM encountered_games
                 WHERE self_puuid = ?1 AND target_puuid = ?2
                   AND (?3 IS NULL OR queue_type = ?3)
                 ORDER BY encountered_at DESC, id DESC
                 LIMIT ?4 OFFSET ?5",
            )
            .map_err(|error| error.to_string())?;
        let data = statement
            .query_map(
                params![self_puuid, target_puuid, queue_type, page_size, offset],
                map_game_row,
            )
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        Ok(EncounterPage {
            data,
            page,
            page_size,
            total,
        })
    }

    pub fn summary(
        &self,
        self_puuid: &str,
        target_puuid: &str,
    ) -> Result<EncounterSummary, String> {
        let connection = self.lock_connection()?;
        let (last_met_at, total) = connection
            .query_row(
                "SELECT MAX(encountered_at), COUNT(*) FROM encountered_games
                 WHERE self_puuid = ?1 AND target_puuid = ?2",
                params![self_puuid, target_puuid],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(|error| error.to_string())?;
        let mut statement = connection
            .prepare(
                "SELECT id, game_id, target_puuid, self_puuid, region, platform_id, queue_type, encountered_at
                 FROM encountered_games
                 WHERE self_puuid = ?1 AND target_puuid = ?2
                 ORDER BY encountered_at DESC, id DESC LIMIT ?3",
            )
            .map_err(|error| error.to_string())?;
        let recent_games = statement
            .query_map(
                params![self_puuid, target_puuid, RECENT_SUMMARY_SIZE],
                map_game_row,
            )
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        Ok(EncounterSummary {
            last_met_at,
            total,
            recent_games,
        })
    }

    pub fn delete_game(&self, id: i64) -> Result<bool, String> {
        let mut connection = self.lock_connection()?;
        removal::delete_game(&mut connection, id).map_err(|error| error.to_string())
    }

    pub fn backfill_completed(&self, key: &str) -> Result<bool, String> {
        let connection = self.lock_connection()?;
        connection
            .query_row(
                "SELECT 1 FROM encounter_metadata WHERE metadata_key = ?1",
                params![key],
                |_| Ok(true),
            )
            .optional()
            .map(|value| value.unwrap_or(false))
            .map_err(|error| error.to_string())
    }

    pub fn mark_backfill_completed(&self, key: &str) -> Result<(), String> {
        let connection = self.lock_connection()?;
        connection
            .execute(
                "INSERT INTO encounter_metadata (metadata_key, metadata_value, updated_at)
                 VALUES (?1, 'v1', ?2)
                 ON CONFLICT(metadata_key) DO UPDATE SET metadata_value = excluded.metadata_value, updated_at = excluded.updated_at",
                params![key, now_millis()],
            )
            .map_err(|error| error.to_string())?;
        Ok(())
    }

    pub(crate) fn lock_connection(&self) -> Result<std::sync::MutexGuard<'_, Connection>, String> {
        self.connection
            .lock()
            .map_err(|_| "遇到过数据库锁不可用".to_owned())
    }
}

fn record_games_locked(
    connection: &mut Connection,
    inputs: &[EncounterGameInput],
) -> Result<i64, String> {
    let transaction = connection
        .transaction()
        .map_err(|error| error.to_string())?;
    let mut inserted = 0;
    for input in inputs {
        let Some(game_id) = parse_game_id(&input.game_id) else {
            continue;
        };
        if !valid_puuid(&input.self_puuid)
            || input.region.trim().is_empty()
            || input.platform_id.trim().is_empty()
        {
            continue;
        }
        if !input
            .participants
            .iter()
            .any(|participant| participant.puuid == input.self_puuid)
        {
            continue;
        }
        for participant in &input.participants {
            if participant.puuid == input.self_puuid || !valid_puuid(&participant.puuid) {
                continue;
            }
            let changed = transaction
                .execute(
                    "INSERT OR IGNORE INTO encountered_games
                        (game_id, target_puuid, self_puuid, region, platform_id, queue_type, encountered_at)
                     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
                     WHERE NOT EXISTS (SELECT 1 FROM encounter_metadata WHERE metadata_key = ?8)",
                    params![
                        game_id,
                        participant.puuid,
                        input.self_puuid,
                        input.region,
                        input.platform_id,
                        input.queue_type,
                        input.encountered_at,
                        removal::key(&input.self_puuid, &participant.puuid, &input.region, game_id),
                    ],
                )
                .map_err(|error| error.to_string())?;
            if changed == 0 {
                continue;
            }
            inserted += 1;
            transaction
                .execute(
                    "INSERT INTO encountered_players
                        (target_puuid, self_puuid, region, platform_id, last_met_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                     ON CONFLICT(target_puuid, self_puuid, region, platform_id) DO UPDATE SET
                        last_met_at = MAX(last_met_at, excluded.last_met_at),
                        updated_at = excluded.updated_at",
                    params![
                        participant.puuid,
                        input.self_puuid,
                        input.region,
                        input.platform_id,
                        input.encountered_at,
                        now_millis(),
                    ],
                )
                .map_err(|error| error.to_string())?;
        }
    }
    transaction.commit().map_err(|error| error.to_string())?;
    Ok(inserted)
}

fn map_game_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<EncounteredGameRecord> {
    Ok(EncounteredGameRecord {
        id: row.get(0)?,
        game_id: row.get::<_, i64>(1)?.to_string(),
        target_puuid: row.get(2)?,
        self_puuid: row.get(3)?,
        region: row.get(4)?,
        platform_id: row.get(5)?,
        queue_type: row.get(6)?,
        encountered_at: row.get(7)?,
    })
}

fn parse_game_id(value: &str) -> Option<i64> {
    let value = value.trim();
    (!value.is_empty() && value.chars().all(|character| character.is_ascii_digit()))
        .then(|| value.parse::<i64>().ok())
        .flatten()
        .filter(|value| *value > 0)
}

pub(crate) fn valid_puuid(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && !value.starts_with("unknown-")
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub(crate) fn now_millis() -> i64 {
    chrono::Utc::now().timestamp_millis()
}
