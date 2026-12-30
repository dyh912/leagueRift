#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggAugmentBuildDto {
    #[serde(flatten)]
    pub statistic: OpggStatisticDto,
    pub ids: Vec<i64>,
    pub rarity: i64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggKiwiAugmentDto {
    pub id: i64,
    pub tier: Option<i64>,
    pub performance: Option<f64>,
    pub popular: Option<f64>,
}

fn opgg_skill_ids(value: &Value, key: &str) -> Vec<i64> {
    value
        .get(key)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|value| {
            value
                .as_i64()
                .filter(|id| (1..=4).contains(id))
                .or_else(|| match value.as_str()? {
                    "Q" => Some(1),
                    "W" => Some(2),
                    "E" => Some(3),
                    "R" => Some(4),
                    other => other.parse().ok().filter(|id| (1..=4).contains(id)),
                })
        })
        .collect()
}

fn normalize_opgg_augments(data: &Value) -> Vec<OpggAugmentBuildDto> {
    // 字段结构已按 opgg-arena-champion.fixture.json 核验，不使用猜测别名。
    data.get("augment_group")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .flat_map(|group| {
            let rarity = group
                .get("rarity")
                .and_then(Value::as_i64)
                .unwrap_or_default();
            group
                .get("augments")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .filter_map(move |augment| {
                    let id = augment
                        .get("id")
                        .and_then(Value::as_i64)
                        .filter(|id| *id > 0)?;
                    Some(OpggAugmentBuildDto {
                        statistic: opgg_statistic(augment),
                        ids: vec![id],
                        rarity,
                    })
                })
        })
        .collect()
}

fn normalize_opgg_kiwi(
    data: &Value,
    request: &OpggChampionAssistantRequest,
) -> Result<OpggChampionAssistantDto, String> {
    let entries = data
        .as_array()
        .ok_or_else(|| "OPGG_SCHEMA: KIWI 强化响应必须为数组".to_owned())?;
    let kiwi_augments = entries
        .iter()
        .filter_map(|entry| {
            Some(OpggKiwiAugmentDto {
                id: entry.get("id")?.as_i64().filter(|id| *id > 0)?,
                tier: entry.get("tier").and_then(Value::as_i64),
                performance: entry.get("performance").and_then(Value::as_f64),
                popular: entry.get("popular").and_then(Value::as_f64),
            })
        })
        .collect();
    Ok(OpggChampionAssistantDto {
        meta: OpggMetaDto {
            source: "op.gg",
            fetched_at: unix_millis(),
            freshness: "live".into(),
            version: "source-unversioned".into(),
            region: request.region.clone(),
            mode: request.mode.clone(),
            position: "none".into(),
            tier: request.tier.clone(),
        },
        champion: OpggChampionDto {
            id: request.champion_id,
            tier: None,
            tier_rank: None,
            win_rate: None,
            pick_rate: None,
            ban_rate: None,
            sample_size: None,
            average_place: None,
            first_place_rate: None,
        },
        matchups: OpggMatchupsDto {
            difficult: vec![],
            favorable: vec![],
        },
        runes: vec![],
        spells: vec![],
        skills: vec![],
        items: OpggItemsDto {
            starter: vec![],
            boots: vec![],
            core: vec![],
            last: vec![],
            prismatic: vec![],
        },
        synergies: vec![],
        augments: vec![],
        kiwi_augments,
    })
}
