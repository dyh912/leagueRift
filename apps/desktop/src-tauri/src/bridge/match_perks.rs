// SGP 将符文页存放在 participant.perks，而 LCU 使用 stats.perk0..5。
// 在桥接层边界统一标准化，供摘要与详情消费方共用。
fn normalized_match_perk_stats(participant: &Value) -> Value {
    let stats = participant.get("stats").unwrap_or(participant);
    // SGP 战斗字段为扁平结构；数据补全过程可能已创建了
    // 部分 stats 对象，该对象不得遮蔽 kills/win/gold/items 字段。
    let mut result = if participant.get("kills").is_some() {
        let mut flat = participant.as_object().cloned().unwrap_or_default();
        flat.remove("stats");
        if let Some(nested) = participant.get("stats").and_then(Value::as_object) {
            flat.extend(nested.clone());
        }
        flat
    } else {
        stats.as_object().cloned().unwrap_or_default()
    };
    let Some(perks) = participant.get("perks").or_else(|| stats.get("perks")) else {
        return Value::Object(result);
    };
    if let Some(styles) = perks.get("styles").and_then(Value::as_array) {
        for (index, style) in styles.iter().enumerate() {
            let (start, count, field) = match string_field(style, "description").as_deref() {
                Some("primaryStyle") => (0, 4, "perkPrimaryStyle"),
                Some("subStyle") => (4, 2, "perkSubStyle"),
                None if index == 0 => (0, 4, "perkPrimaryStyle"),
                None if index == 1 => (4, 2, "perkSubStyle"),
                _ => continue,
            };
            if let Some(id) = int_field(style, "style").filter(|id| *id > 0) {
                result.insert(field.to_owned(), Value::from(id));
            }
            if let Some(selections) = style.get("selections").and_then(Value::as_array) {
                for (offset, selection) in selections.iter().take(count).enumerate() {
                    let slot = start + offset;
                    let Some(id) = int_field(selection, "perk").filter(|id| *id > 0) else {
                        continue;
                    };
                    result.insert(format!("perk{slot}"), Value::from(id));
                    for var in 1..=3 {
                        let key = format!("perk{slot}Var{var}");
                        // 不要把旧版效果值复用到不同的符文上。
                        result.remove(&key);
                        if let Some(value) = int_field(selection, &format!("var{var}")) {
                            result.insert(key, Value::from(value));
                        }
                    }
                }
            }
        }
    }
    if let Some(shards) = perks.get("statPerks").filter(|value| value.is_object()) {
        result.insert("statPerks".to_owned(), shards.clone());
    }
    Value::Object(result)
}

fn normalize_game_perk_stats(game: &mut Value) {
    if let Some(participants) = game.get_mut("participants").and_then(Value::as_array_mut) {
        for participant in participants {
            let stats = normalized_match_perk_stats(participant);
            if let Some(fields) = participant.as_object_mut() {
                fields.insert("stats".to_owned(), stats);
            }
        }
    }
}

#[cfg(test)]
mod match_perks_tests {
    use super::*;

    fn sgp_game() -> Value {
        serde_json::json!({"gameId":123,"queueId":440,"mapId":11,"gameMode":"CLASSIC",
        "participants":[{"participantId":1,"puuid":"current","championId":202,
            "teamId":100,"kills":16,"deaths":3,"assists":8,"win":true,"spell1Id":4,"spell2Id":6,
            "perks":{"styles":[
                {"description":"subStyle","style":8000,"selections":[{"perk":8014,"var1":1298},{"perk":8009,"var1":2270}]},
                {"description":"primaryStyle","style":8100,"selections":[{"perk":8128,"var1":2586,"var2":23,"var3":0},{"perk":8139},{"perk":8140},{"perk":8135}]}
            ],"statPerks":{"offense":5008,"flex":5008,"defense":5001}}
        }]})
    }

    #[test]
    fn sgp_summary_keeps_real_runes_styles_and_shards() {
        let game = sgp_game();
        let summary = normalize_match_with_source(&game, "current", "sgp").unwrap();
        assert_eq!(
            summary.perk_ids,
            vec![8128, 8139, 8140, 8135, 8014, 8009, 5008, 5008, 5001]
        );
        assert_eq!(summary.primary_style_id, 8100);
        assert_eq!(summary.sub_style_id, 8000);
        assert_eq!(summary.kills, 16);
        assert_eq!(summary.spell_ids, vec![4, 6]);
    }

    #[test]
    fn sgp_cached_core_keeps_rune_effects_and_existing_stats() {
        let mut game =
            game_from_sgp_summary(&serde_json::json!({"json":sgp_game()}), "123").unwrap();
        normalize_game_perk_stats(&mut game);
        let stats = &game["participants"][0]["stats"];
        assert_eq!(stats["perk0"], 8128);
        assert_eq!(stats["perk0Var1"], 2586);
        assert_eq!(stats["perk0Var2"], 23);
        assert_eq!(stats["perk4"], 8014);
        assert_eq!(stats["perkSubStyle"], 8000);
        assert_eq!(stats["statPerks"]["flex"], 5008);
        assert_eq!(stats["kills"], 16);
    }

    #[test]
    fn partial_enrichment_stats_cannot_hide_flat_sgp_combat_values() {
        let mut game = sgp_game();
        game["participants"][0]["stats"] = serde_json::json!({"spell1Id":4,"playerAugment1":123});
        normalize_game_perk_stats(&mut game);
        let stats = &game["participants"][0]["stats"];
        assert_eq!(stats["kills"], 16);
        assert_eq!(stats["deaths"], 3);
        assert_eq!(stats["assists"], 8);
        assert_eq!(stats["win"], true);
        assert_eq!(stats["playerAugment1"], 123);
        assert_eq!(stats["perk0"], 8128);
        let summary = normalize_match_with_source(&game, "current", "sgp").unwrap();
        assert_eq!(summary.kills, 16);
        assert_eq!(summary.deaths, 3);
        assert!(summary.win);
    }

    #[test]
    fn legacy_lcu_stats_and_missing_pages_are_preserved() {
        let legacy = serde_json::json!({"stats":{"perk0":8008,"perkPrimaryStyle":8000,"perkSubStyle":8300,"perk0Var1":42}});
        assert_eq!(normalized_match_perk_stats(&legacy), legacy["stats"]);
        let mut game = sgp_game();
        game["participants"][0]
            .as_object_mut()
            .unwrap()
            .remove("perks");
        let summary = normalize_match_with_source(&game, "current", "sgp").unwrap();
        assert!(summary.perk_ids.is_empty());
        assert_eq!(summary.primary_style_id, 0);
        assert_eq!(summary.sub_style_id, 0);
    }

    #[tokio::test]
    #[ignore = "Requires a logged-in League Client; probes real SGP summary rune data"]
    async fn match_perks_real_probe() {
        let connection = find_lcu_connection().expect("LCU_UNAVAILABLE");
        let client = lcu_client().unwrap();
        let current: LcuSummoner =
            lcu_get(&client, &connection, "/lol-summoner/v1/current-summoner")
                .await
                .unwrap();
        let games = fetch_sgp_match_history(&client, &connection, &current.puuid, 0, 10, None)
            .await
            .unwrap();
        let mut verified = 0;
        for raw in games {
            let game = decode_sgp_json_payload(&raw);
            let Some(summary) = normalize_match_with_source(&game, &current.puuid, "sgp") else {
                continue;
            };
            if summary.game_mode != "CLASSIC" {
                continue;
            }
            assert!(!summary.perk_ids.is_empty(), "SGP summary lost rune IDs");
            assert!(summary.primary_style_id > 0 && summary.sub_style_id > 0);
            eprintln!("[match-perks] source=sgp queue={} champion={} perk_count={} keystone={} primary={} secondary={}",
                summary.queue_id, summary.champion_id, summary.perk_ids.len(), summary.perk_ids[0], summary.primary_style_id, summary.sub_style_id);
            verified += 1;
        }
        assert!(
            verified > 0,
            "No classic SGP matches available for acceptance"
        );
        eprintln!("[match-perks] verified={verified}");
    }
}
