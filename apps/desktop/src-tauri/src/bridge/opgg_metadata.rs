#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggMetadataRequest {
    pub region: String,
    pub mode: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpggMetadataDto {
    pub versions: Vec<String>,
    pub tiers: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub supported_regions: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub supported_modes: Option<Vec<String>>,
}

fn normalize_opgg_metadata_tiers(raw: &Value) -> Result<Vec<String>, String> {
    let data = raw
        .get("data")
        .unwrap_or(raw)
        .as_array()
        .ok_or_else(|| "OPGG_SCHEMA: OP.GG tiers 必须为数组".to_owned())?;
    // 当前数据源返回空列表，此处仅接受字符串类型的段位 ID；
    // 未文档化的对象结构不得被猜测并渲染为 UI 选项。
    if data.iter().any(|tier| !tier.is_string()) {
        return Err("OPGG_SCHEMA: OP.GG tiers 格式改变".to_owned());
    }
    Ok(data
        .iter()
        .filter_map(Value::as_str)
        .map(ToOwned::to_owned)
        .collect())
}

#[tauri::command]
pub async fn get_opgg_metadata(
    request: OpggMetadataRequest,
) -> Result<OpggMetadataDto, BridgeError> {
    validate_opgg_request(&OpggChampionAssistantRequest {
        champion_id: 1,
        position: if request.mode == "ranked" {
            "mid"
        } else {
            "none"
        }
        .into(),
        mode: request.mode.clone(),
        region: request.region.clone(),
        tier: "all".into(),
        version: None,
    })
    .map_err(BridgeError::LeagueClientRequest)?;
    if request.mode == "hextech_aram" {
        return Ok(OpggMetadataDto {
            versions: vec![],
            tiers: vec![],
            supported_regions: None,
            supported_modes: None,
        });
    }
    let provider = opgg_provider();
    let (versions, tiers) = tokio::join!(
        provider.get_versions(&request.region, &request.mode),
        provider.get_tiers(&request.mode)
    );
    Ok(OpggMetadataDto {
        versions: versions.map_err(BridgeError::LeagueClientRequest)?,
        tiers: normalize_opgg_metadata_tiers(&tiers.map_err(BridgeError::LeagueClientRequest)?)
            .map_err(BridgeError::LeagueClientRequest)?,
        // 数据源尚未提供大区/模式能力元数据；静态兼容选项
        // 由 LeagueRift 内部维护，不依赖这些数据源字段。
        supported_regions: None,
        supported_modes: None,
    })
}
