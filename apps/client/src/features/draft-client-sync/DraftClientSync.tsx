import { useEffect, useRef, useState } from "react";
import type { DraftSide } from "@leaguerift/domain";
import { readChampionSyncState, supportsChampionSync, writeChampionSync, type ChampionSyncState } from "./api";
import "./DraftClientSync.css";

export interface SyncPick { championId: number; side: DraftSide; label: string }
export interface SyncBinding { lobbyName: string; gameId?: string }
export function DraftClientSync({ scope, picks, forbiddenIds, binding, disabled = false }: {
  scope: string; picks: SyncPick[]; forbiddenIds: number[]; binding?: SyncBinding; disabled?: boolean;
}) {
  const [state, setState] = useState<ChampionSyncState>();
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0), inFlight = useRef(false);
  const identity = JSON.stringify([scope, binding, disabled, picks, forbiddenIds]);
  const latest = useRef(identity); latest.current = identity;
  const snapshot = useRef<ChampionSyncState | undefined>(undefined);
  useEffect(() => {
    generation.current++;
    snapshot.current = undefined; inFlight.current = false;
    setState(undefined); setMessage(""); setSelected(""); setBusy(false);
    return () => { generation.current++; };
  }, [identity]);

  const connectedContext = state ? JSON.stringify(state.context) : "";
  useEffect(() => {
    if (!connectedContext || disabled) return;
    let cancelled = false;
    const token = generation.current;
    let timer: ReturnType<typeof setTimeout>;
    const current = () => !cancelled && token === generation.current && latest.current === identity;
    async function poll() {
      if (!current()) return;
      if (!inFlight.current) {
        inFlight.current = true;
        try {
          const observed = await readChampionSyncState();
          if (!current()) return;
          if (JSON.stringify(observed.context) !== connectedContext) throw new Error("客户端房间、队伍或选人会话已变化，请重新连接");
          snapshot.current = observed; setState(observed);
        } catch (error) {
          if (current()) {
            snapshot.current = undefined; setState(undefined);
            setMessage(error instanceof Error ? error.message : String(error));
          }
        } finally { if (current()) inFlight.current = false; }
      }
      if (current()) timer = setTimeout(() => void poll(), 2000);
    }
    timer = setTimeout(() => void poll(), 2000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [connectedContext, identity, disabled]);

  async function run(lock?: boolean) {
    if (disabled || inFlight.current || !supportsChampionSync()) return;
    const token = generation.current;
    const current = () => token === generation.current && latest.current === identity;
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      const next = await readChampionSyncState();
      if (!current()) return;
      if (binding && (next.context.lobbyName !== binding.lobbyName || (binding.gameId && next.context.gameId !== binding.gameId)))
        throw new Error("当前客户端选人不属于本场已绑定房间");
      const previous = snapshot.current;
      if (previous && JSON.stringify(previous.context) !== JSON.stringify(next.context)) {
        snapshot.current = undefined; setState(undefined);
        throw new Error("客户端房间、队伍或会话已变化，请重新连接");
      }
      snapshot.current = next; setState(next);
      if (lock === undefined) { setMessage("已读取客户端选人状态"); return; }
      if (!previous) throw new Error("请先连接并核验客户端选人状态");
      const pick = picks.find((p) => `${p.side}:${p.championId}` === selected && p.side === next.context.side);
      if (!pick || forbiddenIds.includes(pick.championId)) throw new Error("请选择本方已确认且未被禁用的 Pick");
      if (!next.canPick && !(next.locked && next.championId === pick.championId))
        throw new Error(next.locked ? "客户端已锁定其他英雄，不能覆盖" : "尚未轮到本机玩家选择英雄");
      if (!current()) return;
      const result = await writeChampionSync(pick.championId, forbiddenIds, lock, next.context);
      if (!current()) return;
      setMessage(result.message);
      try {
        const observed = await readChampionSyncState();
        if (!current()) return;
        if (JSON.stringify(observed.context) !== JSON.stringify(next.context)) {
          snapshot.current = undefined; setState(undefined);
          setMessage("客户端选人会话已变化，请重新连接后确认结果");
        } else { snapshot.current = observed; setState(observed); }
      } catch { if (current()) { snapshot.current = undefined; setState(undefined); } }
    } catch (error) {
      if (current()) {
        snapshot.current = undefined; setState(undefined);
        setMessage(error instanceof Error ? error.message : String(error));
      }
    } finally { if (current()) { inFlight.current = false; setBusy(false); } }
  }
  const available = picks.filter((p) => (!state || p.side === state.context.side) && !forbiddenIds.includes(p.championId));
  const chosen = available.find((p) => `${p.side}:${p.championId}` === selected);
  const canSync = Boolean(state && chosen && (state.canPick || (state.locked && state.championId === chosen.championId)));
  return <section className="draft-client-sync" aria-label="英雄联盟客户端同步">
    <strong>同步到英雄联盟客户端</strong>
    <p>仅手动同步本机玩家的已确认 Pick；请先进入自定义房间选人，Ban 保留在 LeagueRift。</p>
    {!supportsChampionSync() ? <p>请在 LeagueRift 桌面端使用客户端同步。</p> : <>
      {state && <p>房间：{state.context.lobbyName} · {state.context.side === "BLUE" ? "蓝方" : "红方"} · 客户端英雄：{state.championId ?? "未选择"} · {state.locked ? "已锁定" : state.canPick ? "可以选择" : "等待本机 Pick 回合"}</p>}
      <div className="draft-client-sync__actions">
        <button type="button" disabled={disabled || busy} onClick={() => void run()}>{state ? "刷新客户端状态" : "连接当前自定义房间"}</button>
        <label>已确认的英雄<select aria-label="同步英雄" disabled={disabled || busy || !state} value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">选择本方 Pick</option>{available.map((p) => <option key={`${p.side}:${p.championId}`} value={`${p.side}:${p.championId}`}>{p.label}</option>)}
        </select></label>
        <button type="button" disabled={disabled || busy || !canSync} onClick={() => void run(false)}>同步到客户端</button>
        <button type="button" disabled={disabled || busy || !canSync} onClick={() => void run(true)}>同步并锁定</button>
      </div>
      {!picks.length && <p>等待 BP 确认并分配自己的英雄。</p>}
      <p role="status" aria-live="polite">{busy ? "正在核验客户端…" : message}</p>
    </>}
  </section>;
}
