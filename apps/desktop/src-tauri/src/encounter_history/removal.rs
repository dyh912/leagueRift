use super::now_millis;
use rusqlite::{Connection, OptionalExtension, params};

// 删除标记采用与本机对局表一致的唯一键，避免影响其他区服。
pub(super) fn key(owner: &str, target: &str, region: &str, game_id: i64) -> String {
    format!("removed:{owner}:{target}:{region}:{game_id}")
}

pub(super) fn delete_game(connection: &mut Connection, id: i64) -> rusqlite::Result<bool> {
    let tx = connection.transaction()?;
    let Some((owner, target, game_id, region)) = tx
        .query_row(
            "SELECT self_puuid, target_puuid, game_id, region FROM encountered_games WHERE id = ?1",
            [id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, String>(3)?,
                ))
            },
        )
        .optional()?
    else {
        return Ok(false);
    };
    tx.execute(
        "INSERT OR IGNORE INTO encounter_metadata (metadata_key, metadata_value, updated_at)
         VALUES (?1, 'removed', ?2)",
        params![key(&owner, &target, &region, game_id), now_millis()],
    )?;
    tx.execute("DELETE FROM encountered_games WHERE id = ?1", [id])?;
    tx.execute(
        "DELETE FROM encountered_players WHERE self_puuid = ?1 AND target_puuid = ?2 AND region = ?3",
        params![owner, target, region],
    )?;
    tx.execute(
        "INSERT INTO encountered_players
            (self_puuid, target_puuid, region, platform_id, last_met_at, updated_at)
         SELECT self_puuid, target_puuid, region, platform_id, MAX(encountered_at), ?3
         FROM encountered_games WHERE self_puuid = ?1 AND target_puuid = ?2 AND region = ?4
         GROUP BY region, platform_id",
        params![owner, target, now_millis(), region],
    )?;
    tx.commit()?;
    Ok(true)
}
