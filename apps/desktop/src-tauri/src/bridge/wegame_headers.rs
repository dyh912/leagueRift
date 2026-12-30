// 从 153 次 GetExpRank 抓包中观察到的固定请求头，与历史段位请求共用。
fn apply_wegame_common_headers(request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
    request
        .header("content-type", "application/json")
        .header("accept", "*/*")
        .header("referer", "https://www.wegame.com.cn/helper/lol/index.html")
        .header("trpc-caller", "wegame.pallas.web.LolBattle")
}

fn apply_wegame_session_headers(
    mut request: reqwest::RequestBuilder,
    session: Option<&WeGameSessionSnapshot>,
) -> reqwest::RequestBuilder {
    if let Some(session) = session {
        if let Some(cookie) = session.cookie.as_deref() {
            request = request.header("cookie", cookie);
        }
        if let Some(authorization) = session.authorization.as_deref() {
            request = request.header("authorization", authorization);
        }
        if let Some(user_agent) = session.user_agent.as_deref() {
            request = request.header("user-agent", user_agent);
        }
    }
    request
}
