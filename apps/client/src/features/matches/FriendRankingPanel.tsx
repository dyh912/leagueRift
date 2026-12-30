import { useEffect, useMemo, useState } from "react";
import type {
  FriendRankingEntry,
  FriendRankings,
} from "@leaguerift/game-bridge";
import {
  profileIcon,
  rankedEmblem,
  rankedTierName,
} from "../../game-data";
import { Badge, Button, ContentCard, EmptyState, ErrorState, Input, Tabs } from "../../ui/primitives";
import "./FriendRankingPanel.css";

type RankedQueue = "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";

const tierScore: Record<string, number> = {
  IRON: 1,
  BRONZE: 2,
  SILVER: 3,
  GOLD: 4,
  PLATINUM: 5,
  EMERALD: 6,
  DIAMOND: 7,
  MASTER: 8,
  GRANDMASTER: 9,
  CHALLENGER: 10,
};

const divisionScore: Record<string, number> = {
  IV: 1,
  III: 2,
  II: 3,
  I: 4,
};

function queueEntry(friend: FriendRankingEntry, queue: RankedQueue) {
  return friend.ranked.find((entry) =>
    entry.queue === queue && (tierScore[entry.tier.toUpperCase()] ?? 0) > 0);
}

function divisionLabel(division: string): string {
  return divisionScore[division.toUpperCase()] ? ` ${division.toUpperCase()}` : "";
}

function rankingScore(friend: FriendRankingEntry, queue: RankedQueue): number {
  const ranked = queueEntry(friend, queue);
  if (!ranked) return -1;
  return (tierScore[ranked.tier.toUpperCase()] ?? 0) * 100_000
    + (divisionScore[ranked.division.toUpperCase()] ?? 0) * 10_000
    + ranked.leaguePoints;
}

function availabilityLabel(friend: FriendRankingEntry): string {
  const availability = friend.availability.toLowerCase();
  if (friend.isCurrentUser) return "当前账号";
  if (availability === "online" || availability === "chat") return friend.gameStatus || "在线";
  if (availability === "away") return "离开";
  if (availability === "dnd") return friend.gameStatus || "游戏中";
  return "离线";
}

export function FriendRankingPanel({
  rankings,
  loading,
  error,
  onRefresh,
  onSelect,
}: {
  rankings?: FriendRankings;
  loading: boolean;
  error?: string;
  onRefresh: () => void;
  onSelect: (friend: FriendRankingEntry) => void;
}) {
  const [queue, setQueue] = useState<RankedQueue>("RANKED_SOLO_5x5");
  const [query, setQuery] = useState("");
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const entries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...(rankings?.entries ?? [])]
      .filter((friend) => !normalized
        || `${friend.gameName}#${friend.tagLine ?? ""}`.toLowerCase().includes(normalized))
      .sort((left, right) => {
        const score = rankingScore(right, queue) - rankingScore(left, queue);
        if (score) return score;
        if (left.isCurrentUser !== right.isCurrentUser) return left.isCurrentUser ? -1 : 1;
        return left.gameName.localeCompare(right.gameName, "zh-CN");
      });
  }, [query, queue, rankings?.entries]);

  const rankedCount = entries.filter((friend) => queueEntry(friend, queue)).length;
  const secondsSinceUpdate = rankings
    ? Math.max(0, Math.floor((clock - new Date(rankings.updatedAt).getTime()) / 1_000))
    : 0;
  const nextRefresh = Math.max(0, 60 - secondsSinceUpdate);

  return <ContentCard className="friend-ranking-panel ui-friend-ranking-panel">
    <header className="friend-ranking-head">
      <div className="ranking-title">
        <span className="ranking-symbol">★</span>
        <div>
          <span className="section-label">好友竞技数据</span>
          <h3>好友段位排行榜</h3>
          <p>{rankings ? `${rankings.entries.length} 位好友 · ${nextRefresh} 秒后自动刷新` : "读取好友排位数据"}</p>
        </div>
      </div>
      <div className="ranking-actions">
        <Tabs
          className="queue-switch"
          variant="segment"
          value={queue}
          onChange={(value) => setQueue(value as RankedQueue)}
          items={[
            { value: "RANKED_SOLO_5x5", label: "单双排" },
            { value: "RANKED_FLEX_SR", label: "灵活排位" },
          ]}
        />
        <Button variant="secondary" size="sm" disabled={loading} onClick={onRefresh}>{loading ? "更新中..." : "立即刷新"}</Button>
      </div>
    </header>

    <div className="friend-ranking-toolbar">
      <label><span>⌕</span><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索好友昵称或标签"/></label>
      <span>{rankedCount} 人已定级</span>
    </div>

    {error && !rankings && <ErrorState title="排行榜读取失败" description={error} action={<Button size="sm" onClick={onRefresh}>重试</Button>}/>}
    {!error && loading && !rankings && <EmptyState title="正在读取好友段位" description="好友较多时可能需要几秒..."/>}

    {rankings && <div className="friend-ranking-table">
      <div className="friend-ranking-row heading">
        <span>#</span><span>段位</span><span>召唤师</span><span>胜负</span><span>胜率</span><span>状态</span>
      </div>
      {entries.map((friend, index) => {
        const ranked = queueEntry(friend, queue);
        const hasLosses = ranked?.losses != null;
        const games = hasLosses ? ranked.wins + ranked.losses! : 0;
        const winRate = games ? Math.round(ranked!.wins / games * 100) : null;
        return <button type="button" className={`friend-ranking-row ${friend.isCurrentUser ? "current" : ""}`} onClick={() => onSelect(friend)} key={friend.id}>
          <b>{index + 1}</b>
          <div className="friend-rank">
            {rankedEmblem(ranked?.tier) ? <img src={rankedEmblem(ranked?.tier)} loading="lazy" decoding="async" alt=""/> : <i/>}
            <span><strong>{ranked ? `${rankedTierName(ranked.tier)}${divisionLabel(ranked.division)}` : "未定级"}</strong><small>{ranked ? `${ranked.leaguePoints} LP` : "暂无排位数据"}</small></span>
          </div>
          <div className="friend-identity">
            <span className="friend-avatar"><img src={profileIcon(friend.profileIconId)} loading="lazy" decoding="async" alt=""/><i className={friend.availability.toLowerCase()}/></span>
            <span><strong>{friend.gameName}</strong><small>{friend.tagLine ? `#${friend.tagLine}` : friend.isCurrentUser ? "你" : ""}</small></span>
          </div>
          <strong>{ranked ? hasLosses ? `${ranked.wins} 胜 ${ranked.losses} 负` : `${ranked.wins} 胜 · 负场暂无` : "-"}</strong>
          <span>{winRate == null ? "-" : `${winRate}%`}</span>
          <Badge tone={friend.availability.toLowerCase() === "offline" ? "neutral" : "success"} className={`friend-presence ${friend.availability.toLowerCase()}`}>{availabilityLabel(friend)}</Badge>
        </button>;
      })}
      {!entries.length && <EmptyState title="没有匹配的好友" description="试试调整搜索关键词或切换队列。"/>}
    </div>}
  </ContentCard>;
}
