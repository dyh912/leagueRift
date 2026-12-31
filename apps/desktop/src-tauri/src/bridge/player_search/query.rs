use super::*;

#[derive(Debug, PartialEq, Eq)]
pub(super) enum SearchQuery {
    Puuid(String),
    Exact(String, String),
    Name(String),
}

pub(super) fn is_player_search_puuid(value: &str) -> bool {
    value.len() == 36 && uuid::Uuid::try_parse(value).is_ok()
}

pub(super) fn parse_player_search_query(input: &str) -> Result<SearchQuery, BridgeError> {
    let cleaned = input.chars().filter(|ch| !ch.is_control() && !matches!(ch,
        '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}' | '\u{fff9}'..='\u{fffb}'
    )).collect::<String>().replace('＃', "#");
    let normalized = cleaned.trim();
    if !valid_display_field(normalized, 128) {
        return Err(search_error("请输入名称、名称#标签或 PUUID"));
    }
    if is_player_search_puuid(normalized) {
        return Ok(SearchQuery::Puuid(normalized.to_ascii_lowercase()));
    }
    if let Some((name, tag)) = normalized.split_once('#') {
        let (name, tag) = (name.trim(), tag.trim());
        if name.is_empty() || tag.is_empty() || tag.contains('#') {
            return Err(search_error("Riot ID 格式应为名称#标签"));
        }
        return Ok(SearchQuery::Exact(name.to_owned(), tag.to_owned()));
    }
    Ok(SearchQuery::Name(normalized.to_owned()))
}

impl SearchQuery {
    pub(super) fn matches_id(&self, name: &str, tag: Option<&str>) -> bool {
        match self {
            Self::Exact(expected_name, expected_tag) => {
                name.to_lowercase() == expected_name.to_lowercase()
                    && tag.is_some_and(|tag| tag.to_lowercase() == expected_tag.to_lowercase())
            }
            Self::Puuid(_) | Self::Name(_) => true,
        }
    }

    pub(super) fn text(&self) -> String {
        match self {
            Self::Puuid(puuid) | Self::Name(puuid) => puuid.clone(),
            Self::Exact(name, tag) => format!("{name}#{tag}"),
        }
    }
}
