import { useEffect, useRef } from "react";
import type { FriendRankingEntry } from "@leaguerift/game-bridge";
import { supportsLocalPlayerSearch } from "../../../bridge/playerSearch";
import { UiSelect } from "../../../ui/UiSelect";
import { ProfileAssetImage } from "../../game-data/LolAssetImage";
import { CareerPrivacyBadge } from "../CareerPrivacy";
import { CopyRiotIdButton } from "../CopyRiotIdButton";
import { PlayerSearchSidebar } from "./PlayerSearchSidebar";
import type { RecentSearchPlayer } from "./recentSearchPlayers";
import { playerSearchRegions, regionReference, searchPlayerKey } from "./searchModel";
import type { usePlayerSearchRequest } from "./usePlayerSearchRequest";
import "./PlayerSearch.css";

const inputLabels = { name: "模糊", exact: "精确", puuid: "PUUID", invalid: "格式无效", empty: "" };

export function WeGameSearchPreview({ profile, onBack }: { profile: FriendRankingEntry; onBack: () => void }) {
  return <section className="player-search-preview">
    <button type="button" onClick={onBack}>返回搜索玩家</button>
    <div>
      <ProfileAssetImage id={profile.profileIconId} alt=""/>
      <span><strong>{profile.gameName}</strong><small>{profile.tagLine && `#${profile.tagLine} · `}{profile.region}</small></span>
      <CopyRiotIdButton gameName={profile.gameName} tagLine={profile.tagLine}/>
    </div>
    <p>WeGame 提供了玩家资料。查看战绩需要在英雄联盟客户端或目标区服核实账号。</p>
  </section>;
}

export function SummonerSearchWorkspace({
  scope, currentPlatform, currentRegion, search, recent, onOpenResult, onChangeRecent,
}: {
  scope: string;
  currentPlatform?: string;
  currentRegion?: string;
  search: ReturnType<typeof usePlayerSearchRequest>;
  recent: RecentSearchPlayer[];
  onOpenResult: (profile: FriendRankingEntry, background?: boolean) => void;
  onChangeRecent: (key: string, action: "pin" | "remove") => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const available = supportsLocalPlayerSearch();
  const valid = search.input.kind !== "empty" && search.input.kind !== "invalid";
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  return <div className="player-search-workspace">
    <PlayerSearchSidebar key={scope} scope={scope} recent={recent} onOpen={onOpenResult} onChangeRecent={onChangeRecent}/>
    <section className="player-search-main" aria-label="搜索召唤师">
      <header className="player-search-header">
        <div className="player-search-title">
          <h2>搜索召唤师</h2>
          {currentPlatform && <details className="player-search-reference">
            <summary>ⓘ 合区参照</summary>
            <div>
              {regionReference.map(([region, names]) => <p key={region}><strong>{region}</strong><span>{names.join("、")}</span></p>)}
              <p>艾欧尼亚、黑色玫瑰、峡谷之巅与体验服独立。跨区查询使用所选区服的 SGP 数据源。</p>
            </div>
          </details>}
        </div>
        <form className="player-search-form" onSubmit={(event) => { event.preventDefault(); void search.submit(); }}>
          {currentPlatform && <UiSelect
            className="player-search-region" ariaLabel="选择大区" value={search.region}
            options={playerSearchRegions(currentPlatform, currentRegion)} onChange={search.chooseRegion}/>}
          <label className="player-search-query">
            <input ref={input} value={search.query} onChange={(event) => search.editQuery(event.target.value)}
              placeholder="请输入" aria-label="召唤师名称、Riot ID 或 PUUID"
              aria-invalid={search.input.kind === "invalid"}
              onKeyDown={(event) => {
                if (event.key === "Escape" && search.searching) {
                  event.preventDefault();
                  search.stop();
                }
              }}/>
            {inputLabels[search.input.kind] && <span data-kind={search.input.kind}>{inputLabels[search.input.kind]}</span>}
          </label>
          {search.searching
            ? <button key="cancel" type="button" className="player-search-cancel" onClick={(event) => {
                event.preventDefault();
                search.stop();
                input.current?.focus({ preventScroll: true });
              }}>取消</button>
            : <button key="submit" type="submit" disabled={!valid || !available}>搜索</button>}
        </form>
        {search.input.kind === "invalid" && <p className="player-search-format-error">输入过长或格式有误，请使用名称、名称#标签或 PUUID。</p>}
        {search.searching && <progress className="player-search-progress" aria-label="搜索进度"
          {...(search.progress?.total ? { max: search.progress.total, value: search.progress.completed } : {})}/>}
      </header>
      <div className="player-search-content" aria-busy={search.searching}>
        {search.results.length > 0 && <section className="player-search-results">
          <h3>搜索结果 ({search.results.length})</h3>
          <ul>{search.results.map((profile) => <li key={searchPlayerKey(profile)}>
            <button type="button" className="player-search-result" onClick={() => onOpenResult(profile)}
              onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
              onAuxClick={(event) => { if (event.button === 1) onOpenResult(profile, true); }}>
              <ProfileAssetImage id={profile.profileIconId} alt="" loading="lazy" decoding="async"/>
              <span className="player-search-player-name">
                <strong title={profile.gameName}>{profile.gameName}</strong>
                <small>{profile.tagLine ? `#${profile.tagLine}` : ""}</small>
              </span>
              <span className="player-search-result-meta">
                {profile.region && <span>{profile.region}</span>}
                {profile.summonerLevel != null && <span>Lv. {profile.summonerLevel}</span>}
                <CareerPrivacyBadge privacy={profile.privacy}/>
                {profile.matchHistoryAvailable === false && <span>WeGame 资料</span>}
              </span>
            </button>
          </li>)}</ul>
        </section>}
        {search.error && <p className="player-search-error" role="alert">{search.error.replace(/^League Client request failed: /, "")}</p>}
        {search.notice && <p className="player-search-status" role="status">{search.notice}</p>}
        {search.searching && <p className="player-search-status" role="status">正在搜索{search.progress?.total ? ` ${search.progress.completed} / ${search.progress.total}` : "…"}</p>}
        {!search.results.length && !search.error && !search.searching && !search.notice && <div className="player-search-empty">
          <strong>{!available ? "本机搜索需要 Windows 桌面版" : search.searched ? "未找到匹配的召唤师" : "暂无搜索结果"}</strong>
          {available && <div>
            <p>搜索名称，例如 <code>示例玩家</code></p>
            <p>按名称和标签精确搜索，例如 <code>示例玩家 #12345</code></p>
            <p>按 PUUID 搜索，例如 <code>deadbeef-cafe-5eed-babe-f00df00df00d</code></p>
          </div>}
        </div>}
      </div>
    </section>
  </div>;
}
