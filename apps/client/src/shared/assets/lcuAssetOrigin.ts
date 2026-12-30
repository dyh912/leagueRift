/**
 * Tauri 2（wry）在 Windows/Android 上仅以 `http://<scheme>.localhost/...`
 * 形式暴露自定义 URI 协议，WebView2 不会路由 `leaguerift://...`，这正是
 * 过去装备/召唤师技能/符文图标失效的原因；macOS 与 Linux 则使用原生的
 * `<scheme>://localhost/...` 形式。Rust 侧处理器会剥离可选的 `/lcu` 前缀，
 * 因此两种形式最终都会映射到相同的资源路径。
 */
const LCU_ASSET_SCHEME = "leaguerift";

export function hasLocalLcuAssetProtocol(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function usesLocalhostSchemeOrigin(userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /Windows|Android/i.test(userAgent);
}

export function lcuAssetOrigin(userAgent?: string): string {
  return usesLocalhostSchemeOrigin(userAgent)
    ? `http://${LCU_ASSET_SCHEME}.localhost`
    : `${LCU_ASSET_SCHEME}://localhost`;
}

/** 返回 `/lol-game-data/assets/...` 路径对应的本地协议 URL；非桌面端环境下返回 null。 */
export function lcuAssetUrl(lcuPath: string, userAgent?: string, gameVersion?: string): string | null {
  if (!hasLocalLcuAssetProtocol()) return null;
  const path = lcuPath.startsWith("/") ? lcuPath : `/${lcuPath}`;
  const version = gameVersion && /^\d+(?:\.\d+){1,4}$/.test(gameVersion) ? `?gameVersion=${encodeURIComponent(gameVersion)}` : "";
  return `${lcuAssetOrigin(userAgent)}/lcu${path}${version}`;
}
