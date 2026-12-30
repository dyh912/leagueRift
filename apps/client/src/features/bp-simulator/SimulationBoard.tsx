import { useState } from "react";
import { DraftClientSync } from "../draft-client-sync/DraftClientSync";
import type { DraftSide, TournamentDraftSession } from "@leaguerift/domain";
import { DraftChampionPortrait } from "../draft-champions/DraftChampionPortrait";
import { DraftChampionPicker } from "../draft-champions/DraftChampionPicker";
import { fullChampionName } from "../draft-champions/championCatalogue";
import { useSimulationChampions } from "./useSimulationChampions";
export function SimulationBoard({ draft, canSubmit, busy = false, blueName = "蓝方", redName = "红方", syncSide, syncScope = "solo", syncDisabled = false, onSubmit }: {
  draft: TournamentDraftSession; canSubmit: boolean; busy?: boolean; blueName?: string; redName?: string; syncSide?: DraftSide; syncScope?: string; syncDisabled?: boolean; onSubmit(id: number): void;
}) {
  const { champions, error, retry, checking } = useSimulationChampions();
  const [selected, setSelected] = useState<number>(), [manual, setManual] = useState("");
  const names = new Map(champions.map(c => [c.id, fullChampionName(c)]));
  const blocked = new Set(draft.currentDisabledChampionIds);
  const complete = draft.phase === "COMPLETE";
  return <section className="bp-sim-board" aria-label="BP 模拟棋盘">
    <header className="bp-sim-turn" aria-live="polite"><h3>{complete ? "本局 BP 已完成" : `${draft.currentSide === "BLUE" ? blueName : redName} · ${draft.phase === "BAN" ? "禁用英雄" : "选择英雄"}`}</h3>
      <span>第 {draft.gameNo} 局 · 第 {draft.currentTurn + (complete ? 0 : 1)} 手</span>
      {!complete && !canSubmit && <p>等待对方操作</p>}</header>
    <div className="bp-sim-teams">{(["BLUE", "RED"] as const).map(side => <article className={`bp-sim-team bp-sim-team--${side.toLowerCase()}`} key={side}>
      <h4>{side === "BLUE" ? blueName : redName}</h4>
      {draft.mode !== "SOLO_NO_BAN" && <div><span>Ban {draft.bans.filter(b => b.side === side).length}</span><div className="bp-sim-slots">
        {draft.bans.filter(b => b.side === side).map(b => <DraftChampionPortrait key={b.id} championId={b.championId} size={34} title={names.get(b.championId) ?? String(b.championId)}/>)}</div></div>}
      <div><span>Pick {draft.picks.filter(p => p.side === side).length}</span><div className="bp-sim-slots">
        {draft.picks.filter(p => p.side === side).map(p => <div key={p.pickOrder}><DraftChampionPortrait championId={p.championId} size={48} title={names.get(p.championId) ?? String(p.championId)}/><small>{names.get(p.championId) ?? p.championId}</small></div>)}</div></div>
    </article>)}</div>
    {draft.inheritedDisabledChampionIds.length > 0 && <details className="bp-sim-history"><summary>之前模拟局已用英雄（{draft.inheritedDisabledChampionIds.length}）</summary><div className="bp-sim-slots">
      {draft.inheritedDisabledChampionIds.map(id => <DraftChampionPortrait key={id} championId={id} size={30} title={names.get(id) ?? String(id)}/>)}</div></details>}
    <DraftClientSync scope={`${syncScope}:${draft.gameNo}`} disabled={syncDisabled || busy}
      picks={draft.picks.filter(p => !syncSide || p.side === syncSide).map(p => ({ championId: p.championId, side: p.side, label: `${p.side === "BLUE" ? blueName : redName} · ${names.get(p.championId) ?? p.championId}` }))}
      forbiddenIds={[...draft.inheritedDisabledChampionIds, ...draft.bans.map(b => b.championId)]}/>
    <DraftChampionPicker champions={champions} selectedId={selected} onSelect={setSelected} disabled={!canSubmit || busy || complete} blockedIds={blocked} checking={checking} error={error} onRetry={retry}
      reasonFor={id => draft.inheritedDisabledChampionIds.includes(id) ? "历史禁用" : draft.bans.some(b => b.championId === id) ? "已 Ban" : blocked.has(id) ? "已 Pick" : ""}
      action={<button disabled={!canSubmit || busy || complete || !selected || blocked.has(selected)} onClick={() => { if (selected) { onSubmit(selected); setSelected(undefined); } }}>
        {complete ? "已完成" : `确认${draft.phase === "BAN" ? "禁用" : "选择"}${selected ? ` · ${names.get(selected) ?? selected}` : ""}`}</button>}/>
    {!complete && <details className="bp-sim-manual"><summary>按英雄 ID 操作</summary><form onSubmit={e => { e.preventDefault(); const id = Number(manual); if (id > 0) { onSubmit(id); setManual(""); } }}>
      <label>英雄 ID<input type="number" min="1" step="1" required value={manual} onChange={e => setManual(e.target.value)}/></label>
      <button disabled={!canSubmit || busy || !manual || blocked.has(Number(manual))}>提交当前回合</button></form></details>}
  </section>;
}
