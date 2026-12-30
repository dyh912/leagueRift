use crate::encounter_history::{EncounterDatabase, now_millis, valid_puuid};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

const MAX_TAG_TEXT_CHARS: usize = 300;
const MAX_LIST_LIMIT: i64 = 500;

#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedPlayerRecord {
    pub target_puuid: String,
    pub self_puuid: String,
    pub region: String,
    pub platform_id: String,
    pub game_name: String,
    pub tag_line: String,
    pub tag_text: String,
    pub updated_at: i64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertSavedPlayerRequest {
    pub target_puuid: String,
    pub self_puuid: String,
    #[serde(default)]
    pub region: String,
    #[serde(default)]
    pub platform_id: String,
    #[serde(default)]
    pub game_name: String,
    #[serde(default)]
    pub tag_line: String,
    pub tag_text: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetSavedPlayerRequest {
    pub self_puuid: String,
    pub target_puuid: String,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListSavedPlayersRequest {
    pub self_puuid: Option<String>,
    pub target_puuids: Option<Vec<String>>,
    #[serde(default = "default_list_limit")]
    pub limit: i64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteSavedPlayerRequest {
    pub self_puuid: String,
    pub target_puuid: String,
}

fn default_list_limit() -> i64 {
    200
}

fn validate_saved_player_pair(self_puuid: &str, target_puuid: &str) -> Result<(), String> {
    if !valid_puuid(self_puuid) || !valid_puuid(target_puuid) || self_puuid == target_puuid {
        return Err("无效的玩家标记标识".to_owned());
    }
    Ok(())
}

fn sanitize_tag_text(raw: &str) -> String {
    raw.trim().chars().take(MAX_TAG_TEXT_CHARS).collect()
}

fn sanitize_short(raw: &str, max_chars: usize) -> String {
    raw.trim().chars().take(max_chars).collect()
}

fn map_saved_player_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<SavedPlayerRecord> {
    Ok(SavedPlayerRecord {
        target_puuid: row.get(0)?,
        self_puuid: row.get(1)?,
        region: row.get(2)?,
        platform_id: row.get(3)?,
        game_name: row.get(4)?,
        tag_line: row.get(5)?,
        tag_text: row.get(6)?,
        updated_at: row.get(7)?,
    })
}

impl EncounterDatabase {
    pub fn upsert_saved_player(
        &self,
        request: UpsertSavedPlayerRequest,
    ) -> Result<Option<SavedPlayerRecord>, String> {
        validate_saved_player_pair(&request.self_puuid, &request.target_puuid)?;
        let tag_text = sanitize_tag_text(&request.tag_text);
        if tag_text.is_empty() {
            self.delete_saved_player(&request.self_puuid, &request.target_puuid)?;
            return Ok(None);
        }

        let region = sanitize_short(&request.region, 32);
        let platform_id = sanitize_short(&request.platform_id, 32);
        let game_name = sanitize_short(&request.game_name, 64);
        let tag_line = sanitize_short(&request.tag_line, 32);
        let updated_at = now_millis();

        let connection = self.lock_connection()?;
        connection
            .execute(
                "INSERT INTO saved_players
                    (target_puuid, self_puuid, region, platform_id, game_name, tag_line, tag_text, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(target_puuid, self_puuid) DO UPDATE SET
                    region = CASE WHEN excluded.region != '' THEN excluded.region ELSE saved_players.region END,
                    platform_id = CASE WHEN excluded.platform_id != '' THEN excluded.platform_id ELSE saved_players.platform_id END,
                    game_name = CASE WHEN excluded.game_name != '' THEN excluded.game_name ELSE saved_players.game_name END,
                    tag_line = CASE WHEN excluded.tag_line != '' THEN excluded.tag_line ELSE saved_players.tag_line END,
                    tag_text = excluded.tag_text,
                    updated_at = excluded.updated_at",
                params![
                    request.target_puuid,
                    request.self_puuid,
                    region,
                    platform_id,
                    game_name,
                    tag_line,
                    tag_text,
                    updated_at,
                ],
            )
            .map_err(|error| error.to_string())?;

        connection
            .query_row(
                "SELECT target_puuid, self_puuid, region, platform_id, game_name, tag_line, tag_text, updated_at
                 FROM saved_players
                 WHERE target_puuid = ?1 AND self_puuid = ?2",
                params![request.target_puuid, request.self_puuid],
                map_saved_player_row,
            )
            .optional()
            .map_err(|error| error.to_string())
    }

    pub fn get_saved_player(
        &self,
        self_puuid: &str,
        target_puuid: &str,
    ) -> Result<Option<SavedPlayerRecord>, String> {
        validate_saved_player_pair(self_puuid, target_puuid)?;
        let connection = self.lock_connection()?;
        connection
            .query_row(
                "SELECT target_puuid, self_puuid, region, platform_id, game_name, tag_line, tag_text, updated_at
                 FROM saved_players
                 WHERE target_puuid = ?1 AND self_puuid = ?2",
                params![target_puuid, self_puuid],
                map_saved_player_row,
            )
            .optional()
            .map_err(|error| error.to_string())
    }

    pub fn list_saved_players(
        &self,
        self_puuid: Option<&str>,
        target_puuids: Option<&[String]>,
        limit: i64,
    ) -> Result<Vec<SavedPlayerRecord>, String> {
        let clamped_limit = limit.clamp(1, MAX_LIST_LIMIT);
        let connection = self.lock_connection()?;

        let mut records = if let Some(self_id) = self_puuid.filter(|value| !value.trim().is_empty())
        {
            if !valid_puuid(self_id) {
                return Err("无效的当前账号标识".to_owned());
            }
            let mut stmt = connection
                .prepare(
                    "SELECT target_puuid, self_puuid, region, platform_id, game_name, tag_line, tag_text, updated_at
                     FROM saved_players
                     WHERE self_puuid = ?1
                     ORDER BY updated_at DESC
                     LIMIT ?2",
                )
                .map_err(|error| error.to_string())?;
            let rows = stmt
                .query_map(params![self_id, clamped_limit], map_saved_player_row)
                .map_err(|error| error.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|error| error.to_string())?
        } else {
            let mut stmt = connection
                .prepare(
                    "SELECT target_puuid, self_puuid, region, platform_id, game_name, tag_line, tag_text, updated_at
                     FROM saved_players
                     ORDER BY updated_at DESC
                     LIMIT ?1",
                )
                .map_err(|error| error.to_string())?;
            let rows = stmt
                .query_map(params![clamped_limit], map_saved_player_row)
                .map_err(|error| error.to_string())?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|error| error.to_string())?
        };

        if let Some(targets) = target_puuids {
            let target_set: std::collections::HashSet<&str> = targets
                .iter()
                .map(String::as_str)
                .filter(|value| valid_puuid(value))
                .collect();
            records.retain(|record| target_set.contains(record.target_puuid.as_str()));
        }

        Ok(records)
    }

    pub fn delete_saved_player(
        &self,
        self_puuid: &str,
        target_puuid: &str,
    ) -> Result<bool, String> {
        validate_saved_player_pair(self_puuid, target_puuid)?;
        let connection = self.lock_connection()?;
        let changed = connection
            .execute(
                "DELETE FROM saved_players WHERE target_puuid = ?1 AND self_puuid = ?2",
                params![target_puuid, self_puuid],
            )
            .map_err(|error| error.to_string())?;
        Ok(changed > 0)
    }
}

#[tauri::command]
pub fn upsert_saved_player(
    state: tauri::State<'_, EncounterDatabase>,
    request: UpsertSavedPlayerRequest,
) -> Result<Option<SavedPlayerRecord>, String> {
    state.upsert_saved_player(request)
}

#[tauri::command]
pub fn get_saved_player(
    state: tauri::State<'_, EncounterDatabase>,
    request: GetSavedPlayerRequest,
) -> Result<Option<SavedPlayerRecord>, String> {
    state.get_saved_player(&request.self_puuid, &request.target_puuid)
}

#[tauri::command]
pub fn list_saved_players(
    state: tauri::State<'_, EncounterDatabase>,
    request: ListSavedPlayersRequest,
) -> Result<Vec<SavedPlayerRecord>, String> {
    state.list_saved_players(
        request.self_puuid.as_deref(),
        request.target_puuids.as_deref(),
        request.limit,
    )
}

#[tauri::command]
pub fn delete_saved_player(
    state: tauri::State<'_, EncounterDatabase>,
    request: DeleteSavedPlayerRequest,
) -> Result<bool, String> {
    state.delete_saved_player(&request.self_puuid, &request.target_puuid)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_db() -> (EncounterDatabase, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "leaguerift-saved-players-test-{}",
            uuid::Uuid::new_v4()
        ));
        let db = EncounterDatabase::open(&dir).expect("open sqlite db");
        (db, dir)
    }

    #[test]
    fn upserts_updates_lists_and_deletes_saved_players() {
        let (db, dir) = temp_db();

        let saved = db
            .upsert_saved_player(UpsertSavedPlayerRequest {
                target_puuid: "target-player-1".into(),
                self_puuid: "self-player-1".into(),
                region: "TENCENT".into(),
                platform_id: "HN1".into(),
                game_name: "Faker".into(),
                tag_line: "KR1".into(),
                tag_text: "  绝活哥，沟通很好  ".into(),
            })
            .expect("upsert")
            .expect("record");
        assert_eq!(saved.tag_text, "绝活哥，沟通很好");
        assert_eq!(saved.game_name, "Faker");

        let fetched = db
            .get_saved_player("self-player-1", "target-player-1")
            .expect("get")
            .expect("found");
        assert_eq!(fetched.tag_text, "绝活哥，沟通很好");

        // 更新时若未重复传入 game_name，则保留已存储的名称。
        let updated = db
            .upsert_saved_player(UpsertSavedPlayerRequest {
                target_puuid: "target-player-1".into(),
                self_puuid: "self-player-1".into(),
                region: String::new(),
                platform_id: String::new(),
                game_name: String::new(),
                tag_line: String::new(),
                tag_text: "野区意识强".into(),
            })
            .expect("update")
            .expect("updated record");
        assert_eq!(updated.game_name, "Faker");
        assert_eq!(updated.tag_text, "野区意识强");

        // 按 self_puuid 隔离存储。
        let other_self = db
            .list_saved_players(Some("self-player-2"), None, 50)
            .expect("list other self");
        assert!(other_self.is_empty());

        let filtered = db
            .list_saved_players(
                Some("self-player-1"),
                Some(&["target-player-1".into(), "missing-2".into()]),
                50,
            )
            .expect("filtered list");
        assert_eq!(filtered.len(), 1);
        assert_eq!(filtered[0].target_puuid, "target-player-1");

        // 空白 tag_text 会移除对应记录。
        let removed = db
            .upsert_saved_player(UpsertSavedPlayerRequest {
                target_puuid: "target-player-1".into(),
                self_puuid: "self-player-1".into(),
                region: String::new(),
                platform_id: String::new(),
                game_name: String::new(),
                tag_line: String::new(),
                tag_text: "   ".into(),
            })
            .expect("blank removes");
        assert!(removed.is_none());
        assert!(
            db.get_saved_player("self-player-1", "target-player-1")
                .expect("after remove")
                .is_none()
        );

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_invalid_or_self_targeting_puuid() {
        let (db, dir) = temp_db();
        assert!(
            db.upsert_saved_player(UpsertSavedPlayerRequest {
                target_puuid: "same-puuid".into(),
                self_puuid: "same-puuid".into(),
                region: String::new(),
                platform_id: String::new(),
                game_name: String::new(),
                tag_line: String::new(),
                tag_text: "self".into(),
            })
            .is_err()
        );
        assert!(db.get_saved_player("self-1", "unknown-123").is_err());
        let _ = std::fs::remove_dir_all(dir);
    }
}
