// MatchCard 高亮标签直接基于内存中已有的摘要参与者数据推导。
// Akari sky 的 ManyTags 要求数值为正且等于队内/全场最大值。
#[derive(Clone, Default)]
struct CurrentParticipantStats {
    kills: i64,
    #[allow(dead_code)] // Akari 的参与者模型保留 K/D/A，此处标签计算仅使用 K+A。
    deaths: i64,
    #[allow(dead_code)]
    assists: i64,
    double_kills: i64,
    triple_kills: i64,
    quadra_kills: i64,
    penta_kills: i64,
    damage: i64,
    taken: i64,
    heal: i64,
    tower: i64,
    shield: Option<i64>,
    gold: i64,
    cs: i64,
    cc: i64,
    solo: Option<i64>,
    knock_up: Option<i64>,
    tower_dive: Option<i64>,
    under_tower: Option<i64>,
    cs_advantage: Option<f64>,
    damage_gold: f64,
    kp: f64,
}

#[derive(Default)]
struct TeamAggregates {
    damage: i64,
    taken: i64,
    heal: i64,
    tower: i64,
    shield: i64,
    gold: i64,
    max_damage: i64,
    max_taken: i64,
    max_heal: i64,
    max_tower: i64,
    max_shield: i64,
    max_gold: i64,
    max_damage_gold: f64,
    max_kills: i64,
    max_kp: f64,
    max_cc: i64,
}

#[derive(Default)]
struct AllPlayerAggregates {
    max_damage: i64,
    max_taken: i64,
    max_heal: i64,
    max_tower: i64,
    max_shield: i64,
    max_gold: i64,
    max_damage_gold: f64,
    max_cs: i64,
    max_kills: i64,
    max_kp: f64,
    max_cc: i64,
}

fn optional_challenge(stats: &Value, name: &str) -> Option<i64> {
    stats
        .get("challenges")
        .and_then(|value| int_field(value, name))
}

fn participant_highlight_stats(participant: &Value, team_kills: i64) -> CurrentParticipantStats {
    let stats = participant.get("stats").unwrap_or(participant);
    let value = |name| int_field(stats, name).unwrap_or_default().max(0);
    let gold = value("goldEarned");
    let kills = value("kills");
    let assists = value("assists");
    CurrentParticipantStats {
        kills,
        deaths: value("deaths"),
        assists,
        double_kills: value("doubleKills"),
        triple_kills: value("tripleKills"),
        quadra_kills: value("quadraKills"),
        penta_kills: value("pentaKills"),
        damage: value("totalDamageDealtToChampions"),
        taken: value("totalDamageTaken"),
        heal: value("totalHeal"),
        tower: value("damageDealtToTurrets"),
        shield: int_field(stats, "totalDamageShieldedOnTeammates").map(|v| v.max(0)),
        gold,
        cs: value("totalMinionsKilled") + value("neutralMinionsKilled"),
        cc: value("timeCCingOthers"),
        solo: optional_challenge(stats, "soloKills"),
        knock_up: optional_challenge(stats, "knockEnemyIntoTeamAndKill"),
        tower_dive: optional_challenge(stats, "killsNearEnemyTurret"),
        under_tower: optional_challenge(stats, "killsUnderOwnTurret"),
        cs_advantage: stats
            .get("challenges")
            .and_then(|v| v.get("maxCsAdvantageOnLaneOpponent"))
            .and_then(Value::as_f64),
        damage_gold: value("totalDamageDealtToChampions") as f64 / gold.max(1) as f64,
        kp: (kills + assists) as f64 / team_kills.max(1) as f64,
    }
}

fn highlight_tag(
    kind: &'static str,
    priority: f64,
    count: Option<i64>,
    value: Option<f64>,
    rate: Option<f64>,
) -> MatchHighlightTag {
    MatchHighlightTag {
        kind,
        priority,
        count,
        value,
        rate,
    }
}

fn build_match_highlight_tags(
    game: &Value,
    participant: &Value,
    participants: &[Value],
    team_identifier: &str,
    team_kills: i64,
    is_cherry_subteam: bool,
) -> Vec<MatchHighlightTag> {
    let mut teams = std::collections::HashMap::<String, i64>::new();
    for candidate in participants {
        let stats = candidate.get("stats").unwrap_or(candidate);
        let identifier = participant_team_identifier(candidate, stats, is_cherry_subteam);
        *teams.entry(identifier).or_default() += int_field(stats, "kills").unwrap_or_default();
    }
    let mut team = TeamAggregates::default();
    let mut all = AllPlayerAggregates::default();
    for candidate in participants {
        let stats = candidate.get("stats").unwrap_or(candidate);
        let identifier = participant_team_identifier(candidate, stats, is_cherry_subteam);
        let current = participant_highlight_stats(candidate, *teams.get(&identifier).unwrap_or(&0));
        all.max_damage = all.max_damage.max(current.damage);
        all.max_taken = all.max_taken.max(current.taken);
        all.max_heal = all.max_heal.max(current.heal);
        all.max_tower = all.max_tower.max(current.tower);
        all.max_shield = all.max_shield.max(current.shield.unwrap_or_default());
        all.max_gold = all.max_gold.max(current.gold);
        all.max_damage_gold = all.max_damage_gold.max(current.damage_gold);
        all.max_cs = all.max_cs.max(current.cs);
        all.max_kills = all.max_kills.max(current.kills);
        all.max_kp = all.max_kp.max(current.kp);
        all.max_cc = all.max_cc.max(current.cc);
        if identifier == team_identifier {
            team.damage += current.damage;
            team.taken += current.taken;
            team.heal += current.heal;
            team.tower += current.tower;
            team.shield += current.shield.unwrap_or_default();
            team.gold += current.gold;
            team.max_damage = team.max_damage.max(current.damage);
            team.max_taken = team.max_taken.max(current.taken);
            team.max_heal = team.max_heal.max(current.heal);
            team.max_tower = team.max_tower.max(current.tower);
            team.max_shield = team.max_shield.max(current.shield.unwrap_or_default());
            team.max_gold = team.max_gold.max(current.gold);
            team.max_damage_gold = team.max_damage_gold.max(current.damage_gold);
            team.max_kills = team.max_kills.max(current.kills);
            team.max_kp = team.max_kp.max(current.kp);
            team.max_cc = team.max_cc.max(current.cc);
        }
    }
    let current = participant_highlight_stats(participant, team_kills);
    let mut tags = Vec::new();
    let penta = current.penta_kills;
    let quadra = (current.quadra_kills - penta).max(0);
    let triple = (current.triple_kills - quadra - penta).max(0);
    let double = (current.double_kills - triple - quadra - penta).max(0);
    for (kind, count, priority) in [
        ("penta", penta, 20000.0),
        ("quadra", quadra, 1300.0),
        ("triple", triple, 300.0 + triple as f64 * 15.0),
        ("double", double, 100.0 + double as f64 * 10.0),
    ] {
        if count > 0 {
            tags.push(highlight_tag(kind, priority, Some(count), None, None));
        }
    }
    let mut ranked = |value: i64,
                      team_max: i64,
                      all_max: i64,
                      team_total: i64,
                      best: &'static str,
                      team_kind: &'static str,
                      best_priority: f64,
                      team_priority: f64| {
        if value <= 0 {
            return;
        }
        let rate = (team_total > 0).then_some(value as f64 / team_total.max(1) as f64 * 100.0);
        if value == all_max {
            tags.push(highlight_tag(
                best,
                best_priority,
                None,
                Some(value as f64),
                rate,
            ));
        } else if value == team_max {
            tags.push(highlight_tag(
                team_kind,
                team_priority,
                None,
                Some(value as f64),
                rate,
            ));
        }
    };
    ranked(
        current.damage,
        team.max_damage,
        all.max_damage,
        team.damage,
        "damage-best",
        "damage-team",
        1800.0,
        1750.0,
    );
    ranked(
        current.taken,
        team.max_taken,
        all.max_taken,
        team.taken,
        "taken-best",
        "taken-team",
        1400.0,
        1350.0,
    );
    ranked(
        current.heal,
        team.max_heal,
        all.max_heal,
        team.heal,
        "heal-best",
        "heal-team",
        1600.0,
        1550.0,
    );
    ranked(
        current.tower,
        team.max_tower,
        all.max_tower,
        team.tower,
        "tower-best",
        "tower-team",
        900.0,
        850.0,
    );
    if let Some(shield) = current.shield {
        ranked(
            shield,
            team.max_shield,
            all.max_shield,
            team.shield,
            "shield-best",
            "shield-team",
            1500.0,
            1450.0,
        );
    }
    ranked(
        current.gold,
        team.max_gold,
        all.max_gold,
        team.gold,
        "gold-best",
        "gold-team",
        700.0,
        650.0,
    );
    ranked(
        current.kills,
        team.max_kills,
        all.max_kills,
        0,
        "kills-best",
        "kills-team",
        1200.0,
        1150.0,
    );
    ranked(
        current.cc,
        team.max_cc,
        all.max_cc,
        0,
        "cc-best",
        "cc-team",
        1750.0,
        1700.0,
    );
    drop(ranked);
    if let Some(count) = current.solo.filter(|count| *count >= 2) {
        tags.push(highlight_tag("solo", 1700.0, Some(count), None, None));
    }
    if current.damage_gold > 0.0 {
        let kind = if current.damage_gold == all.max_damage_gold {
            Some(("damage-gold-best", 1800.0))
        } else if current.damage_gold == team.max_damage_gold {
            Some(("damage-gold-team", 930.0))
        } else {
            None
        };
        if let Some((kind, priority)) = kind {
            tags.push(highlight_tag(
                kind,
                priority,
                None,
                None,
                Some(current.damage_gold * 100.0),
            ));
        }
    }
    if current.cs > 0 && current.cs == all.max_cs {
        tags.push(highlight_tag(
            "cs-best",
            600.0,
            None,
            Some(current.cs as f64),
            None,
        ));
    }
    if let Some(value) = current.cs_advantage.filter(|value| *value >= 40.0) {
        tags.push(highlight_tag(
            "cs-advantage",
            750.0 + value * 10.0,
            None,
            Some(value),
            None,
        ));
    }
    if current.kp > 0.0 {
        let kind = if current.kp == all.max_kp {
            Some(("kp-best", 1100.0))
        } else if current.kp == team.max_kp {
            Some(("kp-team", 1050.0))
        } else {
            None
        };
        if let Some((kind, priority)) = kind {
            tags.push(highlight_tag(
                kind,
                priority,
                None,
                None,
                Some(current.kp * 100.0),
            ));
        }
    }
    if let Some(count) = current.knock_up.filter(|count| *count >= 6) {
        tags.push(highlight_tag("knock-up", 660.0, Some(count), None, None));
    }
    let map_id = int_field(game, "mapId").unwrap_or_default();
    let duration_minutes = int_field(game, "gameDuration").unwrap_or_default() as f64 / 60.0;
    if map_id == 11 || map_id == 12 {
        let dive_divisor = if map_id == 11 { 5.0 } else { 1.5 };
        let under_divisor = if map_id == 11 { 6.0 } else { 1.5 };
        if let Some(count) = current
            .tower_dive
            .filter(|count| *count > 0 && *count as f64 >= duration_minutes / dive_divisor)
        {
            tags.push(highlight_tag("tower-dive", 1660.0, Some(count), None, None));
        }
        if let Some(count) = current
            .under_tower
            .filter(|count| *count > 0 && *count as f64 >= duration_minutes / under_divisor)
        {
            tags.push(highlight_tag(
                "under-tower",
                1640.0,
                Some(count),
                None,
                None,
            ));
        }
    }
    tags.sort_by(|a, b| b.priority.total_cmp(&a.priority));
    tags
}

#[cfg(test)]
mod match_highlight_tag_tests {
    use super::*;
    use serde_json::json;

    fn tags(current: Value, opponent: Value) -> Vec<MatchHighlightTag> {
        let players = vec![
            json!({"teamId": 100, "stats": current}),
            json!({"teamId": 200, "stats": opponent}),
        ];
        build_match_highlight_tags(
            &json!({"mapId": 11, "gameDuration": 2700}),
            &players[0],
            &players,
            "TEAM-100",
            10,
            false,
        )
    }

    fn find<'a>(tags: &'a [MatchHighlightTag], kind: &str) -> Option<&'a MatchHighlightTag> {
        tags.iter().find(|tag| tag.kind == kind)
    }

    #[test]
    fn multikill_counts_do_not_overlap() {
        let result = tags(json!({"doubleKills": 3, "tripleKills": 1}), json!({}));
        assert_eq!(find(&result, "double").and_then(|tag| tag.count), Some(2));
        assert_eq!(find(&result, "triple").and_then(|tag| tag.count), Some(1));
        let result = tags(
            json!({"doubleKills": 1, "tripleKills": 1, "quadraKills": 1, "pentaKills": 1}),
            json!({}),
        );
        assert_eq!(
            result
                .iter()
                .filter(|tag| ["double", "triple", "quadra", "penta"].contains(&tag.kind))
                .count(),
            1
        );
        assert!(find(&result, "penta").is_some());
    }

    #[test]
    fn cs_advantage_tower_and_damage_gold_match_akari() {
        let result = tags(
            json!({"challenges": {"maxCsAdvantageOnLaneOpponent": 68}, "damageDealtToTurrets": 8000,
                "totalDamageDealtToChampions": 16938, "goldEarned": 10000}),
            json!({"damageDealtToTurrets": 2000, "totalDamageDealtToChampions": 10000, "goldEarned": 10000}),
        );
        assert_eq!(find(&result, "cs-advantage").unwrap().priority, 1430.0);
        assert_eq!(find(&result, "tower-best").unwrap().value, Some(8000.0));
        assert!(
            (find(&result, "damage-gold-best").unwrap().rate.unwrap() - 169.38).abs() < 0.00001
        );
        assert!(result
            .windows(2)
            .all(|pair| pair[0].priority >= pair[1].priority));
    }

    #[test]
    fn team_best_is_distinct_from_all_player_best_and_ties_are_allowed() {
        let current = json!({"totalDamageDealtToChampions": 16938, "goldEarned": 10000});
        let higher = json!({"totalDamageDealtToChampions": 20000, "goldEarned": 10000});
        let result = tags(current.clone(), higher);
        assert!(find(&result, "damage-team").is_some());
        assert!(find(&result, "damage-best").is_none());
        let tied = tags(current.clone(), current);
        assert!(find(&tied, "damage-best").is_some());
        let tied_other = tags(
            json!({"totalDamageDealtToChampions": 16938, "goldEarned": 10000}),
            json!({"totalDamageDealtToChampions": 16938, "goldEarned": 10000}),
        );
        assert!(find(&tied_other, "damage-best").is_some());
    }

    #[test]
    fn absent_challenges_do_not_create_challenge_tags() {
        let result = tags(json!({"kills": 5, "assists": 2}), json!({}));
        for kind in [
            "solo",
            "cs-advantage",
            "knock-up",
            "tower-dive",
            "under-tower",
        ] {
            assert!(find(&result, kind).is_none());
        }
    }
}
