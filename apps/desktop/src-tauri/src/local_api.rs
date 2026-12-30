use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalApiStatus {
    pub state: &'static str,
    pub message: String,
}

#[tauri::command]
pub fn get_local_api_status() -> LocalApiStatus {
    LocalApiStatus {
        state: "ready",
        message: "本机能力已由 Tauri Rust 原生桥接运行（无内置 Node 进程）".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_native_rust_bridge_ready_without_node_process() {
        let status = get_local_api_status();
        assert_eq!(status.state, "ready");
        assert!(status.message.contains("Rust"));
    }
}
