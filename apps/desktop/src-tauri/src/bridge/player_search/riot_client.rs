use super::*;

pub(super) struct RiotClient {
    port: u16,
    token: String,
}

#[derive(Deserialize)]
struct AliasHit {
    puuid: String,
}

#[derive(Deserialize)]
pub(super) struct RiotId {
    #[serde(rename = "gameName")]
    pub game_name: String,
    #[serde(rename = "tagLine")]
    pub tag_line: String,
}

#[derive(Deserialize)]
struct Nameset {
    puuid: String,
    gnt: RiotId,
}

#[derive(Deserialize)]
struct Namesets {
    namesets: Vec<Nameset>,
}

impl RiotClient {
    pub(super) fn for_league(connection: &LcuConnection) -> Option<Self> {
        let cache = lcu_connection_cache().lock().ok()?;
        let active = cache.as_ref()?.active.as_ref()?;
        if connection != &active.connection {
            return None;
        }
        let pid = active.pid;
        drop(cache);
        let args = process_command_line(pid)?;
        let port = find_command_line_argument(&args, "--riotclient-app-port=")?
            .parse()
            .ok()?;
        let token = find_command_line_argument(&args, "--riotclient-auth-token=")?.to_owned();
        Some(Self { port, token })
    }

    fn request(
        &self,
        client: &Client,
        method: reqwest::Method,
        path: &str,
    ) -> reqwest::RequestBuilder {
        client
            .request(method, format!("https://127.0.0.1:{}{path}", self.port))
            .basic_auth("riot", Some(&self.token))
    }

    pub(super) async fn aliases(
        &self,
        client: &Client,
        name: &str,
        tag: Option<&str>,
    ) -> Result<Vec<String>, BridgeError> {
        let mut path = format!(
            "/player-account/aliases/v1/lookup?gameName={}",
            encode_query_component(name)
        );
        if let Some(tag) = tag {
            path.push_str("&tagLine=");
            path.push_str(&encode_query_component(tag));
        }
        let request = self.request(client, reqwest::Method::GET, &path);
        Ok(read_lookup::<Vec<AliasHit>>(request)
            .await?
            .unwrap_or_default()
            .into_iter()
            .map(|hit| hit.puuid)
            .collect())
    }

    pub(super) async fn names(
        &self,
        client: &Client,
        puuids: &[&str],
    ) -> Result<HashMap<String, RiotId>, BridgeError> {
        let request = self
            .request(
                client,
                reqwest::Method::POST,
                "/player-account/lookup/v1/namesets-for-puuids",
            )
            .json(&serde_json::json!({ "puuids": puuids }));
        Ok(read_lookup::<Namesets>(request)
            .await?
            .into_iter()
            .flat_map(|payload| payload.namesets)
            .map(|row| (row.puuid.to_ascii_lowercase(), row.gnt))
            .collect())
    }
}

pub(super) async fn read_lookup<T: serde::de::DeserializeOwned>(
    request: reqwest::RequestBuilder,
) -> Result<Option<T>, BridgeError> {
    let response = request
        .send()
        .await
        .map_err(|_| search_error("本机查询连接失败"))?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !response.status().is_success() {
        return Err(search_error(format!(
            "本机查询返回 HTTP {}",
            response.status().as_u16()
        )));
    }
    response
        .json()
        .await
        .map(Some)
        .map_err(|_| search_error("本机查询返回的数据格式不受支持"))
}
