import { useEffect, useMemo, useRef, useState } from "react";
import type { FriendRankingEntry, LeagueSnapshot, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { championName, damageNumber, durationLabel, kdaRatio, profileIcon, queueName } from "../../../game-data";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { CareerPrivacyBadge } from "../CareerPrivacy";
import { buildJungleStyleSummary } from "../JunglePathingCard";
import { percentageValue, shouldShowCreepScoreContext } from "../matchDisplayRules";
import {
  type buildOverview,
  friendPresenceRank,
  friendStatusLabel,
  searchRankLabel,
  searchRecordLabel,
  shortDate,
  shortPlayerId,
  summonerMatchesQuery,
} from "./filtersAndSelectors";
import {
  type QuickSummoner,
  regionReference,
  searchRegions,
  summaryPreviewCountOptions,
} from "./typesAndConstants";

// 战绩页快速召唤师标签、摘要图预览与召唤师搜索面板组件。
export function QuickSummonerButton({
  summoner,
  active,
  onClick,
  onClose,
}: {
  summoner: QuickSummoner;
  active?: boolean;
  onClick: () => void;
  onClose?: () => void;
}) {
  const close = (event: { stopPropagation: () => void; preventDefault: () => void }) => {
    event.stopPropagation();
    event.preventDefault();
    onClose?.();
  };
  return <button
    type="button"
    className={`summoner-tab ${active ? "active" : ""}`}
    onClick={onClick}
  >
    <img src={profileIcon(summoner.profileIconId)} loading="lazy" decoding="async" alt=""/>
    <span><strong>{summoner.gameName}</strong>{summoner.tagLine && <small>#{summoner.tagLine}</small>}</span>
    {summoner.kind !== "current" && onClose
      ? <i
          className="summoner-tab-close"
          role="button"
          tabIndex={0}
          aria-label={`关闭 ${summoner.gameName}`}
          onMouseDown={close}
          onClick={close}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") close(event);
          }}
        >×</i>
      : <i/>}
  </button>;
}

export function MatchSummaryPreview({
  matches,
  overview,
  account,
  championNames,
  jungleDetails = [],
  count,
  onCountChange,
  onExport,
  onClose,
}: {
  matches: RecentMatch[];
  overview: ReturnType<typeof buildOverview>;
  account?: LeagueSnapshot["account"];
  championNames?: ReadonlyMap<number, string>;
  jungleDetails?: MatchDetail[];
  count: number;
  onCountChange: (count: number) => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const previewMatches = useMemo(() => matches.slice(0, count), [count, matches]);
  const jungleStyle = useMemo(() => buildJungleStyleSummary({
    matches: previewMatches,
    details: jungleDetails,
    puuid: account?.puuid,
  }), [account?.puuid, jungleDetails, previewMatches]);
  const riotId = account?.gameName
    ? `${account.gameName}${account.tagLine ? ` #${account.tagLine}` : ""}`
    : "当前玩家";
  return <div className="summary-preview-backdrop" role="dialog" aria-modal="true" aria-label="战绩摘要图预览" onMouseDown={onClose}>
    <article className="summary-preview-modal" onMouseDown={(event) => event.stopPropagation()}>
      <header className="summary-preview-toolbar">
        <div className="summary-preview-title"><strong>战绩摘要图预览</strong><span>当前页 {overview.games} 场 · {overview.wins} 胜 {overview.losses} 负</span></div>
        <div className="summary-preview-actions">
          <div className="summary-preview-count" aria-label="选择摘要图场次数量">
            {summaryPreviewCountOptions.map((option) => <button
              type="button"
              className={count === option ? "active" : ""}
              onClick={() => onCountChange(option)}
              disabled={option > matches.length}
              key={option}
            >{option} 场</button>)}
          </div>
          <button type="button" className="summary-preview-export" onClick={onExport} disabled={!previewMatches.length}>导出 PNG</button>
          <button type="button" className="summary-preview-close" onClick={onClose} aria-label="关闭摘要图预览">×</button>
        </div>
      </header>
      <section className="summary-poster">
        <header className="summary-poster-head">
          <div className="summary-poster-player">
            <img src={profileIcon(account?.profileIconId)} loading="lazy" decoding="async" alt=""/>
            <div>
              <span>LeagueRift 战绩摘要</span>
              <h2>{riotId}</h2>
              <small>{account?.region ?? "本地账号"} · 最近 {previewMatches.length} 场</small>
            </div>
          </div>
          <dl className="summary-poster-stats">
            <div><dt>胜率</dt><dd>{overview.winRate}%</dd></div>
            <div><dt>平均 KDA</dt><dd>{overview.averageKda}</dd></div>
            <div><dt>参团率</dt><dd>{overview.participation}%</dd></div>
            {overview.showCreepScore && <div><dt>补刀/分</dt><dd>{overview.csPerMinute}</dd></div>}
          </dl>
        </header>
        <div className="summary-poster-champions">
          {overview.champions.slice(0, 5).map(([championId, stats]) => <span key={championId}>
            <ChampionAssetImage id={championId} loading="lazy" decoding="async" alt=""/>
            <b>{championName(championId, championNames)}</b>
            <small>{stats.games} 场</small>
          </span>)}
        </div>
        {jungleStyle && <section className="summary-poster-jungle">
          <div>
            <span>{jungleStyle.title}</span>
            <strong>{jungleStyle.shortText}</strong>
            <small>{jungleStyle.sampleCount} 场时间线样本</small>
          </div>
          <p>{jungleStyle.mapText}</p>
          <p>{jungleStyle.earlyText}</p>
          <p>{jungleStyle.objectiveText}</p>
        </section>}
        <div className="summary-poster-list">
          {previewMatches.map((match) => <div className={`summary-poster-row ${match.win ? "win" : "loss"}`} key={match.gameId}>
            <strong>{match.win ? "胜利" : "失败"}</strong>
            <ChampionAssetImage id={match.championId} loading="lazy" decoding="async" alt=""/>
            <div className="summary-poster-main">
              <b>{championName(match.championId, championNames)}</b>
              <span>{queueName(match)} · {durationLabel(match.durationSeconds)} · {shortDate(match.startedAt)}</span>
            </div>
            <div className="summary-poster-kda">
              <b>{match.kills} / {match.deaths} / {match.assists}</b>
              <span>{kdaRatio(match)} KDA</span>
            </div>
            <div className="summary-poster-metrics">
              <span>参团 {percentageValue(match.killParticipation)}%</span>
              <span>伤害 {damageNumber(match.damageToChampions)}</span>
              {shouldShowCreepScoreContext(match) && <span>CS {(match.creepScore / Math.max(1, match.durationSeconds / 60)).toFixed(1)}/分</span>}
            </div>
          </div>)}
        </div>
      </section>
    </article>
  </div>;
}

export function RegionSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (region: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);
  return <div
    ref={rootRef}
    className={`region-select ${open ? "open" : ""}`}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
        setOpen(false);
      }
    }}
  >
    <button
      type="button"
      className="region-select-button"
      aria-haspopup="listbox"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
    >
      <span>{value}</span><i>⌄</i>
    </button>
    {open && <div className="region-options" role="listbox">
      {searchRegions.map((entry) => <button
        type="button"
        role="option"
        aria-selected={entry === value}
        className={entry === value ? "selected" : ""}
        onClick={() => {
          onChange(entry);
          setOpen(false);
        }}
        key={entry}
      >
        <span>{entry}</span>{entry === value && <i>✓</i>}
      </button>)}
    </div>}
  </div>;
}

export function SummonerSearchWorkspace({
  region,
  query,
  searching,
  error,
  results,
  quickSummoners,
  friendEntries,
  onRegionChange,
  onQueryChange,
  onSubmit,
  onOpenResult,
  onOpenSummoner,
}: {
  region: string;
  query: string;
  searching: boolean;
  error: string;
  results: FriendRankingEntry[];
  quickSummoners: QuickSummoner[];
  friendEntries: FriendRankingEntry[];
  onRegionChange: (region: string) => void;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  onOpenResult: (profile: FriendRankingEntry) => void;
  onOpenSummoner: (summoner: QuickSummoner) => void;
}) {
  const recent = quickSummoners.filter((item) => summonerMatchesQuery(item, query));
  const friends = friendEntries
    .filter((friend) => !friend.isCurrentUser)
    .map((friend) => ({
      id: friend.id,
      gameName: friend.gameName,
      tagLine: friend.tagLine,
      profileIconId: friend.profileIconId,
      label: friendStatusLabel(friend),
      kind: "friend" as const,
      availability: friend.availability,
      gameStatus: friend.gameStatus,
      friend,
    }))
    .filter((friend) => summonerMatchesQuery(friend, query))
    .sort((left, right) => {
      const presence = friendPresenceRank(left.friend) - friendPresenceRank(right.friend);
      if (presence) return presence;
      return left.gameName.localeCompare(right.gameName, "zh-CN");
    })
    .slice(0, query.trim() ? 16 : 10);
  const hasQuickPane = recent.length > 0 || friends.length > 0;
  const renderQuickList = (items: QuickSummoner[]) => items.map((item) => <button type="button" onClick={() => onOpenSummoner(item)} key={`${item.kind}-${item.id}`}>
    <img src={profileIcon(item.profileIconId)} loading="lazy" decoding="async" alt=""/>
    <span><strong>{item.gameName}</strong><small>{item.tagLine ? `#${item.tagLine}` : item.label}</small></span>
    {item.availability && <i className={item.availability.toLowerCase()}/>}
  </button>);

  return <div className={`summoner-search-workspace ${hasQuickPane ? "" : "single"}`}>
    {hasQuickPane && <aside className="summoner-quick-pane">
      {recent.length > 0 && <section className="summoner-quick-section recent"><h3>最近访问 ({recent.length})</h3>{renderQuickList(recent)}</section>}
      {friends.length > 0 && <section className="summoner-quick-section friends"><h3>{query.trim() ? "好友匹配" : "好友在线"} ({friends.length})</h3>{renderQuickList(friends)}</section>}
    </aside>}
    <section className="summoner-search-panel">
      <header>
        <h2>搜索召唤师</h2>
        <div className="region-reference" tabIndex={0}>
          <button type="button">ⓘ 合区参照</button>
          <div className="region-reference-panel">
            {regionReference.map(([group, names]) => <section key={group}>
              <b>{group}</b>
              <span>{names.map((name) => <i key={name}>{name}</i>)}</span>
            </section>)}
            <footer>
              <span>ⓘ 艾欧尼亚、黑色玫瑰、峡谷之巅、体验服仍保持各自独立。</span>
              <span>ⓘ 跨区搜索会优先使用当前客户端可用的数据源。</span>
            </footer>
          </div>
        </div>
      </header>
      <form className="summoner-search-form" onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}>
        <RegionSelect value={region} onChange={onRegionChange}/>
        <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="请输入"/>
        <button type="submit" disabled={searching || !query.trim()}><span>⌕</span>{searching ? "搜索中" : "搜索"}</button>
      </form>
      {error
        ? <div className="summoner-search-empty error"><strong>搜索失败</strong><span>{error}</span></div>
        : results.length > 0
          ? <div className="summoner-search-results">
            <header>
              <strong>搜索结果 ({results.length})</strong>
              <span>确认头像、ID、区服和段位后，再点击查看战绩。</span>
            </header>
            {results.map((profile) => <button
              type="button"
              className="summoner-search-result"
              onClick={() => onOpenResult(profile)}
              key={`${profile.platformId ?? "current"}-${profile.id}`}
            >
              <img src={profileIcon(profile.profileIconId)} loading="lazy" decoding="async" alt=""/>
              <span className="summoner-result-name">
                <strong>{profile.gameName}</strong>
                <small>{profile.tagLine ? `#${profile.tagLine}` : "无标签"}</small>
                <CareerPrivacyBadge privacy={profile.privacy}/>
              </span>
              <span className="summoner-result-id">
                <b>{profile.region ?? region}</b>
                <small title={profile.id}>ID {shortPlayerId(profile.id)}</small>
              </span>
              <span className="summoner-result-rank">
                <strong>{searchRankLabel(profile)}</strong>
                <small>{searchRecordLabel(profile)}</small>
              </span>
              <span className={`summoner-result-status ${profile.availability.toLowerCase()}`}>
                {friendStatusLabel(profile)}
              </span>
              <em>查看</em>
            </button>)}
          </div>
          : <div className="summoner-search-empty">
            <strong>{searching ? "正在搜索..." : "暂无搜索结果"}</strong>
            <span>搜索名称，如 <b>船见结衣</b></span>
            <span>按照名称和标签精确搜索，如 <b>岁纳京子 #12345</b></span>
            <span>按照 PUUID 搜索，如 <b>deadbeef-cafe-5eed-babe-f00df00df00d</b></span>
          </div>}
    </section>
  </div>;
}
