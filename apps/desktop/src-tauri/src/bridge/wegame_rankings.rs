const WEGAME_SEARCH_PLAYER_URL: &str =
    "https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/SearchPlayer";
const WEGAME_SUMMONER_INFO_URL: &str =
    "https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/GetSummonerInfo";
const WEGAME_RECENT_STAT_URL: &str =
    "https://www.wegame.com.cn/api/v1/wegame.pallas.game.LolBattle/GetPlayerRecentStat";
use hero_ranking::{HeroRankingFailure, map_wegame_business_error, map_wegame_request_error};

#[derive(Clone)]
struct WeGameProfile {
    game_name: String,
    tag_line: Option<String>,
    profile_icon_id: Option<i64>,
    area_id: i64,
    hero_ranking_candidates: Vec<i64>,
}

#[derive(Serialize)]
struct WeGameSearchPlayerRequest<'a> {
    nickname: &'a str,
    tag: i64,
    page_size: i64,
    from_src: &'static str,
}

#[derive(Deserialize)]
struct WeGameSearchPlayerResponse {
    result: Option<WeGameResult>,
    players: Option<Vec<WeGameSearchPlayer>>,
}

#[derive(Deserialize)]
struct WeGameSearchPlayer {
    openid: Option<String>,
    area: Option<i64>,
    icon_id: Option<i64>,
}

#[derive(Serialize)]
struct WeGamePlayerRequest<'a> {
    account_type: i64,
    id: &'a str,
    area: i64,
    from_src: &'static str,
}

#[derive(Deserialize)]
struct WeGameSummonerInfoResponse {
    result: Option<WeGameResult>,
    summoner: Option<WeGameSummonerInfo>,
}

#[derive(Deserialize)]
struct WeGameSummonerInfo {
    name: Option<String>,
    icon_id: Option<i64>,
}

#[derive(Deserialize)]
struct WeGameRecentStatResponse {
    result: Option<WeGameResult>,
    recent_state: Option<WeGameRecentState>,
}

#[derive(Deserialize)]
struct WeGameRecentState {
    common_use_champions: Option<Vec<WeGameChampionUsage>>,
}

#[derive(Deserialize)]
struct WeGameChampionUsage {
    key: Option<i64>,
}

#[derive(Deserialize)]
struct WeGameResult {
    error_code: Option<i64>,
}

async fn search_wegame_profile(
    state: &WeGameSessionState,
    query: &str,
    platform: Option<&str>,
) -> Result<Option<WeGameProfile>, HeroRankingFailure> {
    let Some(session) = state.snapshot() else {
        return Err(HeroRankingFailure::SessionRequired);
    };
    let client = http_clients().external.clone();
    let search_body = WeGameSearchPlayerRequest {
        nickname: query,
        tag: 0,
        page_size: 10,
        from_src: "lol_helper",
    };
    let search_request = apply_wegame_common_headers(client.post(WEGAME_SEARCH_PLAYER_URL));
    let search_response = apply_wegame_session_headers(search_request, Some(&session))
        .json(&search_body)
        .send()
        .await
        .map_err(map_wegame_request_error)?;
    let status = search_response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            401 | 403 => HeroRankingFailure::Unauthorized,
            429 => HeroRankingFailure::RateLimited,
            500..=599 => HeroRankingFailure::Upstream,
            _ => HeroRankingFailure::Upstream,
        });
    }
    let payload = search_response
        .json::<WeGameSearchPlayerResponse>()
        .await
        .map_err(|_| HeroRankingFailure::SchemaChanged)?;
    validate_candidate_result(&payload.result)?;
    for player in payload.players.ok_or(HeroRankingFailure::SchemaChanged)? {
        let Some(openid) = player.openid.as_deref().filter(|value| !value.is_empty()) else {
            continue;
        };
        let Some(area_id) = player.area else {
            continue;
        };
        if platform.is_some_and(|platform| wegame_platform_id(area_id) != Some(platform)) {
            continue;
        }
        let info_body = WeGamePlayerRequest {
            account_type: 2,
            id: openid,
            area: area_id,
            from_src: "lol_helper",
        };
        let info_request = apply_wegame_common_headers(client.post(WEGAME_SUMMONER_INFO_URL));
        let info_response = apply_wegame_session_headers(info_request, Some(&session))
            .json(&info_body)
            .send()
            .await
            .map_err(map_wegame_request_error)?;
        if !info_response.status().is_success() {
            continue;
        }
        let info = info_response
            .json::<WeGameSummonerInfoResponse>()
            .await
            .map_err(|_| HeroRankingFailure::SchemaChanged)?;
        validate_candidate_result(&info.result)?;
        let summoner = info.summoner.ok_or(HeroRankingFailure::SchemaChanged)?;
        let Some(full_name) = summoner.name.as_deref().filter(|value| !value.is_empty()) else {
            continue;
        };
        let (query_name, query_tag) = split_riot_id(query)
            .map(|(name, tag)| (name, Some(tag)))
            .unwrap_or((query, None));
        if !wegame_name_matches(Some(full_name), query_name, query_tag) {
            continue;
        }

        let recent_body = WeGamePlayerRequest {
            account_type: 2,
            id: openid,
            area: area_id,
            from_src: "lol_helper",
        };
        let recent_request = apply_wegame_common_headers(client.post(WEGAME_RECENT_STAT_URL));
        let hero_ranking_candidates =
            match apply_wegame_session_headers(recent_request, Some(&session))
                .json(&recent_body)
                .send()
                .await
            {
                Ok(response) if response.status().is_success() => response
                    .json::<WeGameRecentStatResponse>()
                    .await
                    .ok()
                    .and_then(|payload| {
                        validate_candidate_result(&payload.result).ok()?;
                        Some(
                            payload
                                .recent_state?
                                .common_use_champions?
                                .into_iter()
                                .filter_map(|entry| entry.key)
                                .filter(|champion_id| (1..=9999).contains(champion_id))
                                .take(20)
                                .collect::<Vec<_>>(),
                        )
                    })
                    .unwrap_or_default(),
                _ => Vec::new(),
            };
        let (game_name, tag_line) = split_riot_id(full_name)
            .map(|(name, tag)| (name.to_owned(), Some(tag.to_owned())))
            .unwrap_or_else(|| (full_name.to_owned(), None));
        return Ok(Some(WeGameProfile {
            game_name,
            tag_line,
            profile_icon_id: summoner.icon_id.or(player.icon_id),
            area_id,
            hero_ranking_candidates,
        }));
    }
    Ok(None)
}

fn wegame_area_id(platform_id: Option<&str>, region: Option<&str>) -> Option<i64> {
    for candidate in [platform_id, region].into_iter().flatten() {
        let value = candidate.trim().to_ascii_uppercase();
        let area = match value.as_str() {
            "HN1" | "艾欧尼亚" | "艾欧尼亚（当前）" => Some(1),
            "祖安" => Some(3),
            "诺克萨斯" => Some(4),
            "班德尔城" => Some(5),
            "比尔吉沃特" => Some(2),
            "德玛西亚" => Some(6),
            "皮尔特沃夫" => Some(7),
            "战争学院" => Some(8),
            "弗雷尔卓德" => Some(9),
            "巨神峰" => Some(10),
            "雷瑟守备" => Some(11),
            "无畏先锋" => Some(12),
            "裁决之地" => Some(13),
            "HN10" | "黑色玫瑰" => Some(14),
            "暗影岛" => Some(15),
            "恕瑞玛" => Some(16),
            "钢铁烈阳" => Some(17),
            "水晶之痕" => Some(18),
            "均衡教派" => Some(19),
            "扭曲丛林" => Some(20),
            "影流" => Some(22),
            "守望之海" => Some(23),
            "征服之海" => Some(24),
            "卡拉曼达" => Some(25),
            "巨龙之巢" => Some(26),
            "皮城警备" => Some(27),
            "BGP2" | "峡谷之巅" => Some(31),
            "男爵领域" => Some(30),
            _ => None,
        };
        if area.is_some() {
            return area;
        }
    }
    None
}

fn wegame_platform_id(area_id: i64) -> Option<&'static str> {
    match area_id {
        1 => Some("HN1"),
        14 => Some("HN10"),
        31 => Some("BGP2"),
        3 | 7 | 10 | 19 | 22 | 23 | 30 => Some("NJ100"),
        4 | 8 | 11 | 15 | 24 | 25 => Some("GZ100"),
        5 | 13 | 17 | 18 | 27 => Some("CQ100"),
        2 | 9 | 20 => Some("TJ100"),
        6 | 12 | 16 | 26 => Some("TJ101"),
        _ => None,
    }
}

fn wegame_area_name(area_id: i64) -> &'static str {
    match area_id {
        1 => "艾欧尼亚",
        2 => "比尔吉沃特",
        3 => "祖安",
        4 => "诺克萨斯",
        5 => "班德尔城",
        6 => "德玛西亚",
        7 => "皮尔特沃夫",
        8 => "战争学院",
        9 => "弗雷尔卓德",
        10 => "巨神峰",
        11 => "雷瑟守备",
        12 => "无畏先锋",
        13 => "裁决之地",
        14 => "黑色玫瑰",
        15 => "暗影岛",
        16 => "恕瑞玛",
        17 => "钢铁烈阳",
        18 => "水晶之痕",
        19 => "均衡教派",
        20 => "扭曲丛林",
        22 => "影流",
        23 => "守望之海",
        24 => "征服之海",
        25 => "卡拉曼达",
        26 => "巨龙之巢",
        27 => "皮城警备",
        30 => "男爵领域",
        31 => "峡谷之巅",
        _ => "未知大区",
    }
}

fn wegame_name_matches(name: Option<&str>, game_name: &str, tag_line: Option<&str>) -> bool {
    let Some(name) = name.map(str::trim).filter(|value| !value.is_empty()) else {
        return false;
    };
    if let Some(tag_line) = tag_line.map(str::trim).filter(|value| !value.is_empty()) {
        return name.eq_ignore_ascii_case(&format!("{game_name}#{tag_line}"));
    }
    name.split_once('#')
        .map(|(name, _)| name)
        .unwrap_or(name)
        .eq_ignore_ascii_case(game_name.trim())
}

#[cfg(test)]
mod wegame_ranking_tests {
    use super::{wegame_area_id, wegame_area_name, wegame_name_matches, wegame_platform_id};

    #[test]
    fn maps_only_confirmed_wegame_area_ids() {
        assert_eq!(wegame_area_id(Some("HN1"), None), Some(1));
        assert_eq!(wegame_area_id(Some("HN10"), None), Some(14));
        assert_eq!(wegame_area_id(Some("BGP2"), None), Some(31));
        assert_eq!(wegame_area_id(None, Some("黑色玫瑰")), Some(14));
        assert_eq!(wegame_area_id(None, Some("祖安")), Some(3));
        assert_eq!(wegame_area_id(Some("unknown"), Some("祖安")), Some(3));
        assert_eq!(wegame_area_id(None, Some("诺克萨斯")), Some(4));
        assert_eq!(wegame_area_id(None, Some("班德尔城")), Some(5));
        assert_eq!(wegame_area_id(None, Some("皮城警备")), Some(27));
        assert_eq!(wegame_area_id(None, Some("男爵领域")), Some(30));
        assert_eq!(wegame_area_id(Some("TJ100"), None), None);
    }

    #[test]
    fn requires_exact_riot_id_when_tagline_is_available() {
        assert!(wegame_name_matches(
            Some("测试玩家#12345"),
            "测试玩家",
            Some("12345"),
        ));
        assert!(!wegame_name_matches(
            Some("测试玩家#54321"),
            "测试玩家",
            Some("12345"),
        ));
        assert!(wegame_name_matches(
            Some("测试玩家#54321"),
            "测试玩家",
            None
        ));
    }

    #[test]
    fn maps_wegame_area_to_safe_display_and_platform_values() {
        assert_eq!(wegame_area_name(1), "艾欧尼亚");
        assert_eq!(wegame_area_name(31), "峡谷之巅");
        assert_eq!(wegame_platform_id(1), Some("HN1"));
        assert_eq!(wegame_platform_id(14), Some("HN10"));
        assert_eq!(wegame_platform_id(3), Some("NJ100"));
        assert_eq!(wegame_platform_id(999), None);
    }
}

fn validate_candidate_result(result: &Option<WeGameResult>) -> Result<(), HeroRankingFailure> {
    let code = result
        .as_ref()
        .and_then(|v| v.error_code)
        .ok_or(HeroRankingFailure::SchemaChanged)?;
    if code == 0 {
        Ok(())
    } else {
        Err(map_wegame_business_error(code))
    }
}

