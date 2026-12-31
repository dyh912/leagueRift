import { Channel, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { PlayerSearchFriends, PlayerSearchProgress, PlayerSearchResponse } from "@leaguerift/game-bridge";
import { isTauri, schedule } from "./runtime";

export function supportsLocalPlayerSearch(): boolean {
  return isTauri;
}

export function queryPlayerSearch(
  requestId: string,
  query: string,
  platformId: string,
  onProgress: (progress: PlayerSearchProgress) => void,
): Promise<PlayerSearchResponse> {
  if (!isTauri) return Promise.reject(new Error("请在 Windows 桌面版连接英雄联盟客户端后搜索。"));
  const progress = new Channel<PlayerSearchProgress>(onProgress);
  return invoke<PlayerSearchResponse>("search_player_profiles", { requestId, query, platformId, progress });
}

export function cancelPlayerSearch(requestId: string): void {
  if (isTauri) void invoke("cancel_player_search", { requestId }).catch(() => undefined);
}

export function getPlayerSearchFriends(scope: string): Promise<PlayerSearchFriends> {
  return schedule(`player-search-friends:${scope}`, () => invoke("get_player_search_friends"), "interactive", { timeoutMs: 12_000 });
}

export function launchSearchFriendSpectate(puuid: string, platformId?: string): Promise<void> {
  return invoke("launch_search_friend_spectate", { puuid, platformId });
}

export function subscribePlayerSearchFriends(onChange: (reconnect: boolean) => void): () => void {
  let disposed = false;
  const unlisten: Array<() => void> = [];
  const attach = (event: string, reconnect: boolean) => {
    void listen(event, () => onChange(reconnect)).then((cleanup) => {
      if (disposed) cleanup();
      else unlisten.push(cleanup);
    }).catch(() => undefined);
  };
  attach("lcu://friends-changed", false);
  attach("lcu://connection", true);
  return () => {
    disposed = true;
    unlisten.forEach((cleanup) => cleanup());
  };
}
