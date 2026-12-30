CREATE TABLE IF NOT EXISTS saved_players (
    target_puuid TEXT NOT NULL,
    self_puuid TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT '',
    platform_id TEXT NOT NULL DEFAULT '',
    game_name TEXT NOT NULL DEFAULT '',
    tag_line TEXT NOT NULL DEFAULT '',
    tag_text TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (target_puuid, self_puuid)
);

CREATE INDEX IF NOT EXISTS idx_saved_players_self_updated
    ON saved_players (self_puuid, updated_at DESC);
