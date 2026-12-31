import { useMemo, useState, type ReactNode } from "react";
import type { FriendRankingEntry } from "@leaguerift/game-bridge";
import { launchSearchFriendSpectate, supportsLocalPlayerSearch } from "../../../bridge/playerSearch";
import { ProfileAssetImage } from "../../game-data/LolAssetImage";
import { profileFromQuickSummoner } from "../history-support/filtersAndSelectors";
import type { RecentSearchPlayer } from "./recentSearchPlayers";
import { friendSearchProfile, matchesSidebarFilter, searchPlayerKey, sortSearchFriends } from "./searchModel";
import { usePlayerSearchFriends } from "./usePlayerSearchFriends";

type OpenResult = (profile: FriendRankingEntry, background?: boolean) => void;

function PlayerSearchRow({ profile, actions, onOpen }: { profile: FriendRankingEntry; actions?: ReactNode; onOpen: OpenResult }) {
  const presence = profile.availability.toLowerCase();
  return <li className="player-search-side-row">
    <button type="button" className="player-search-side-player"
      onClick={() => onOpen(profile)}
      onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
      onAuxClick={(event) => { if (event.button === 1) onOpen(profile, true); }}>
      <span className="player-search-avatar">
        <ProfileAssetImage id={profile.profileIconId} alt="" loading="lazy" decoding="async"/>
        {presence && <i data-presence={presence} aria-hidden="true"/>}
      </span>
      <span className="player-search-player-name">
        <strong title={profile.gameName}>{profile.gameName}</strong>
        <small>{profile.tagLine ? `#${profile.tagLine}` : ""}</small>
      </span>
      {profile.region && !presence && <small className="player-search-row-region">{profile.region}</small>}
    </button>
    {actions && <div className="player-search-row-actions">{actions}</div>}
  </li>;
}

export function PlayerSearchSidebar({
  scope, recent, onOpen, onChangeRecent,
}: {
  scope: string;
  recent: RecentSearchPlayer[];
  onOpen: OpenResult;
  onChangeRecent: (key: string, action: "pin" | "remove") => void;
}) {
  const [recentFilter, setRecentFilter] = useState("");
  const [friendFilter, setFriendFilter] = useState("");
  const [observing, setObserving] = useState<string>();
  const [spectateStatus, setSpectateStatus] = useState("");
  const friends = usePlayerSearchFriends(scope);
  const friendSnapshot = friends.data;
  const sorted = useMemo(() => sortSearchFriends(friendSnapshot?.entries ?? []), [friendSnapshot]);
  const visibleFriends = sorted.filter((friend) => matchesSidebarFilter(friend, friendFilter));
  const visits = recent.filter((player) => matchesSidebarFilter(player, recentFilter));
  const pinned = visits.filter((player) => player.pinned);
  const unpinned = visits.filter((player) => !player.pinned);

  async function spectate(id: string, platformId?: string) {
    if (observing) return;
    setObserving(id);
    setSpectateStatus("");
    try {
      await launchSearchFriendSpectate(id, platformId);
      setSpectateStatus("已请求客户端启动观战");
    } catch (error) {
      setSpectateStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setObserving(undefined);
    }
  }

  function visitRow(player: RecentSearchPlayer) {
    const key = searchPlayerKey(player);
    const profile = profileFromQuickSummoner({ ...player, kind: "player", label: "最近访问" });
    const pin = player.pinned ? "取消置顶" : "置顶";
    return <PlayerSearchRow key={key} profile={profile} onOpen={onOpen} actions={<>
      <button type="button" title={pin} aria-label={`${pin} ${player.gameName}`} aria-pressed={player.pinned} onClick={() => onChangeRecent(key, "pin")}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="m10 15-5 5m7-17 8 8-3 1-3 3-1 4-8-8 4-1 3-3z" strokeWidth="1.7" strokeLinejoin="round"/>
        </svg>
      </button>
      <button type="button" title="移除记录" aria-label={`移除 ${player.gameName}`} onClick={() => onChangeRecent(key, "remove")}>×</button>
    </>}/>;
  }

  return <aside className="player-search-sidebar" aria-label="快捷查找">
    <section className="player-search-side-section">
      <header className="player-search-side-header">
        <h3>最近访问</h3>
        <input value={recentFilter} onChange={(event) => setRecentFilter(event.target.value)} placeholder="搜索" aria-label="筛选最近访问"/>
      </header>
      <div className="player-search-side-scroll">
        {pinned.length > 0 && <section><h4>置顶 ({pinned.length})</h4><ul>{pinned.map(visitRow)}</ul></section>}
        {unpinned.length > 0 && <section><h4>近期 ({unpinned.length})</h4><ul>{unpinned.map(visitRow)}</ul></section>}
        {!visits.length && <p className="player-search-side-empty">{recentFilter ? "没有匹配的访问记录" : "暂无访问记录"}</p>}
      </div>
    </section>
    <section className="player-search-side-section">
      <header className="player-search-side-header">
        <h3>好友 ({visibleFriends.length})</h3>
        <input value={friendFilter} onChange={(event) => setFriendFilter(event.target.value)} placeholder="搜索" aria-label="筛选 League 好友"/>
      </header>
      {spectateStatus && <p className="player-search-friend-message" role="status">{spectateStatus}</p>}
      <div className="player-search-side-scroll">
        {friends.loading && <p className="player-search-side-empty" role="status">正在读取好友</p>}
        {friends.error && <p className="player-search-side-empty" role="alert">无法读取好友，请检查本机客户端连接。</p>}
        {!friends.loading && !friends.error && !visibleFriends.length && <p className="player-search-side-empty">
          {supportsLocalPlayerSearch() ? (friendFilter ? "没有匹配的好友" : "暂无好友") : "请在 Windows 桌面版查看 League 好友"}
        </p>}
        {friendSnapshot && <ul>{visibleFriends.map((friend) => {
          const profile = friendSearchProfile(friend, friendSnapshot);
          return <PlayerSearchRow key={searchPlayerKey(profile)} profile={profile} onOpen={onOpen}
            actions={friend.canSpectate && <button type="button" title="观战"
              aria-label={`观战 ${profile.gameName}`} disabled={Boolean(observing)}
              onClick={() => void spectate(profile.id, profile.platformId)}>
              {observing === profile.id ? "…" : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z" strokeWidth="1.7"/>
                <circle cx="12" cy="12" r="2.4" strokeWidth="1.7"/>
              </svg>}
            </button>}/>;
        })}</ul>}
      </div>
    </section>
  </aside>;
}
