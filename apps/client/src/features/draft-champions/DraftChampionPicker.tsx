import { useMemo, useState, type ReactNode } from "react";
import { DraftChampionPortrait } from "./DraftChampionPortrait";
import { draftLaneLabels, draftLanes, filterDraftChampions, fullChampionName, type DraftChampion, type DraftLane } from "./championCatalogue";
import "./DraftChampionPicker.css";

export function DraftChampionPicker({ champions, selectedId, onSelect, disabled = false, blockedIds, reasonFor, action, checking, error, onRetry }: {
  champions: DraftChampion[]; selectedId?: number; onSelect(id?: number): void; disabled?: boolean;
  blockedIds?: ReadonlySet<number>; reasonFor?: (id: number) => string; action?: ReactNode;
  checking?: boolean; error?: string; onRetry?: () => void;
}) {
  const [search, setSearch] = useState("");
  const [lane, setLane] = useState<DraftLane | "ALL">("ALL");
  const [failed, setFailed] = useState(new Set<number>());
  const [retryRevision, setRetryRevision] = useState(0);
  const filtered = useMemo(() => filterDraftChampions(champions, lane, search), [champions, lane, search]);
  return <section className="draft-champion-picker" aria-label="BP 英雄选择">
    <div className="draft-champion-picker__search"><label>搜索英雄<input value={search} onChange={event => { setSearch(event.target.value); onSelect(undefined); }} placeholder="称号、姓名、英文名或 ID"/></label>{action}</div>
    <div className="draft-champion-picker__lanes" role="group" aria-label="按分路筛选英雄">
      {(["ALL", ...draftLanes] as const).map(value => <button key={value} type="button" aria-pressed={lane === value} onClick={() => { setLane(value); onSelect(undefined); }}>
        {draftLaneLabels[value]}<span>{value === "ALL" ? champions.length : champions.filter(c => c.lanes.includes(value)).length}</span>
      </button>)}
    </div>
    <div className="draft-champion-picker__status" role="status"><span>{draftLaneLabels[lane]} · {filtered.length} 位英雄{checking ? " · 检查资料更新中…" : ""}</span><small>分路筛选不限制实际选人</small></div>
    {error && <p className="draft-champion-picker__message" role="status">{error} {onRetry && <button type="button" onClick={onRetry} disabled={checking}>重试目录更新</button>}</p>}
    {failed.size > 0 && <p className="draft-champion-picker__message" role="status">{failed.size} 张头像暂未加载。<button type="button" onClick={() => { setFailed(new Set()); setRetryRevision(value => value + 1); }}>重试图片</button></p>}
    <div className="draft-champion-picker__grid" aria-label="英雄列表">{filtered.map(champion => {
      const reason = reasonFor?.(champion.id) ?? "";
      const name = fullChampionName(champion);
      return <button type="button" className={`draft-champion-card ${reason ? "draft-champion-card--blocked" : ""}`} key={champion.id}
        disabled={disabled || blockedIds?.has(champion.id)} aria-pressed={selectedId === champion.id} aria-label={reason ? `${name} · ${reason}` : name} title={reason || name} onClick={() => onSelect(champion.id)}>
        <DraftChampionPortrait championId={champion.id} alias={champion.alias} title={name} retryRevision={retryRevision} onExhausted={() => setFailed(current => new Set([...current, champion.id]))}/>
        <span className="draft-champion-card__title">{champion.title}</span><strong className="draft-champion-card__name">{champion.name}</strong>
        {reason && <small>{reason}</small>}
      </button>;
    })}</div>
    {!filtered.length && <div className="draft-champion-picker__empty" role="status">当前分路没有符合搜索条件的英雄。<button type="button" onClick={() => { setLane("ALL"); setSearch(""); onSelect(undefined); }}>显示全部英雄</button></div>}
  </section>;
}
