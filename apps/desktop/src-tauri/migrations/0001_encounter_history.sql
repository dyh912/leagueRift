CREATE TABLE IF NOT EXISTS encountered_players (
    target_puuid TEXT NOT NULL,
    self_puuid TEXT NOT NULL,
    region TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    last_met_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (target_puuid, self_puuid, region, platform_id)
);

CREATE TABLE IF NOT EXISTS encountered_games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL,
    target_puuid TEXT NOT NULL,
    self_puuid TEXT NOT NULL,
    region TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    queue_type TEXT,
    encountered_at INTEGER NOT NULL,
    UNIQUE (game_id, target_puuid, self_puuid, region)
);

CREATE INDEX IF NOT EXISTS idx_encountered_games_pair_time
    ON encountered_games (self_puuid, target_puuid, encountered_at DESC);

CREATE INDEX IF NOT EXISTS idx_encountered_games_game_id
    ON encountered_games (game_id);

CREATE TABLE IF NOT EXISTS encounter_game_snapshots (
    game_id INTEGER PRIMARY KEY,
    self_puuid TEXT NOT NULL,
    region TEXT NOT NULL,
    platform_id TEXT NOT NULL,
    queue_type TEXT,
    participants_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS encounter_metadata (
    metadata_key TEXT PRIMARY KEY,
    metadata_value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
);
