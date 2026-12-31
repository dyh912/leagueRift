use super::*;

struct RosterRead {
    session: String,
    game_id: String,
    started: Instant,
    attempts: usize,
    game: Option<RemoteLiveGame>,
}

static ROSTER_READ: OnceLock<tokio::sync::Mutex<Option<RosterRead>>> = OnceLock::new();

/// 加载期只查询本机登录玩家自己的对局。LCU 已给齐阵容时无需额外网络读取。
pub(super) async fn supplement(
    client: &Client,
    connection: &LcuConnection,
    snapshot: &mut CurrentGameSnapshot,
) {
    let Some(game_id) = snapshot
        .game_id
        .as_ref()
        .filter(|id| id.as_str() != "0" && id.as_str() != "-1")
    else {
        return;
    };
    let Some(platform) = snapshot.platform_id.as_ref() else {
        return;
    };
    if !matches!(snapshot.phase, "game-start" | "in-game")
        || !matches!(snapshot.queue_id, Some(400 | 420 | 430 | 440 | 480 | 490))
        || !is_resolved_public_puuid(&snapshot.local_puuid)
        || snapshot
            .teams
            .iter()
            .flat_map(|team| &team.players)
            .filter(|player| is_resolved_public_puuid(&player.puuid))
            .count()
            >= 10
    {
        return;
    }
    let cache = ROSTER_READ.get_or_init(|| tokio::sync::Mutex::new(None));
    let identity = connection_identity(connection);
    let mut state = cache.lock().await;
    let mut attempts = 0;
    if let Some(active) = state
        .as_ref()
        .filter(|entry| entry.session == identity && &entry.game_id == game_id)
    {
        if let Some(game) = &active.game {
            merge(snapshot, game);
            return;
        }
        if active.attempts >= 4 || active.started.elapsed() < Duration::from_secs(3) {
            return;
        }
        attempts = active.attempts;
    }
    let started = Instant::now();
    *state = Some(RosterRead {
        session: identity,
        game_id: game_id.clone(),
        started,
        attempts: attempts + 1,
        game: None,
    });
    drop(state);

    let (client, connection, puuid, platform, game_id) = (
        client.clone(),
        connection.clone(),
        snapshot.local_puuid.clone(),
        platform.clone(),
        game_id.clone(),
    );
    tokio::spawn(async move {
        let request = fetch_remote_live_game_raw(&client, &connection, &puuid, &platform);
        let Ok(Ok(RemoteGameProbe::InGame(payload))) =
            tokio::time::timeout(Duration::from_millis(1600), request).await
        else {
            return;
        };
        let Ok(game) = normalize_remote_live_game(&payload, &puuid, &platform) else {
            return;
        };
        let mut state = cache.lock().await;
        if let Some(entry) = state
            .as_mut()
            .filter(|entry| entry.started == started && game.game_id == game_id)
        {
            entry.game = Some(game);
        }
    });
}

pub(super) fn merge(snapshot: &mut CurrentGameSnapshot, game: &RemoteLiveGame) {
    if snapshot.game_id.as_deref() != Some(&game.game_id)
        || game
            .queue_id
            .is_some_and(|queue| snapshot.queue_id != Some(queue))
        || game.blue_team.len() != 5
        || game.red_team.len() != 5
    {
        return;
    }
    let players = game.blue_team.iter().chain(&game.red_team);
    let identities: HashSet<_> = players
        .clone()
        .map(|player| player.puuid.as_str())
        .collect();
    if identities.len() != 10 || !identities.contains(snapshot.local_puuid.as_str()) {
        return;
    }
    let teams = [
        ("TEAM-100", "蓝色方", "blue", &game.blue_team),
        ("TEAM-200", "红色方", "red", &game.red_team),
    ];
    // LCU 已确认的玩家与同队归属必须一致，避免把两个对局的数据拼在一起。
    if snapshot.teams.iter().any(|team| {
        team.players.iter().any(|player| {
            is_resolved_public_puuid(&player.puuid)
                && !teams.iter().any(|(id, _, _, roster)| {
                    *id == team.id && roster.iter().any(|entry| entry.puuid == player.puuid)
                })
        })
    }) {
        return;
    }
    for (id, name, side, roster) in teams {
        let index = snapshot
            .teams
            .iter()
            .position(|team| team.id == id)
            .unwrap_or_else(|| {
                snapshot.teams.push(CurrentGameTeam {
                    id: id.to_owned(),
                    name: name.to_owned(),
                    side: side.to_owned(),
                    players: Vec::new(),
                });
                snapshot.teams.len() - 1
            });
        let team = &mut snapshot.teams[index];
        team.players
            .retain(|player| is_resolved_public_puuid(&player.puuid));
        for (slot, member) in roster.iter().enumerate() {
            if team
                .players
                .iter()
                .any(|player| player.puuid == member.puuid)
            {
                continue;
            }
            let participant = serde_json::json!({
                "puuid": member.puuid, "gameName": member.game_name, "tagLine": member.tag_line,
                "championId": member.champion_id, "profileIconId": member.profile_icon_id,
                "spell1Id": member.spell_ids.first(), "spell2Id": member.spell_ids.get(1),
                "selectedPosition": member.position,
            });
            if let Some(mut player) = current_game_player_from_value(
                &participant,
                id,
                side,
                slot,
                &snapshot.local_puuid,
                &HashSet::new(),
            ) {
                player.platform_id = snapshot.platform_id.clone();
                player.region = snapshot.region.clone();
                team.players.push(player);
            }
        }
    }
}
