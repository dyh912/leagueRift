import { useEffect, useState } from "react";
import { simulationDraft, type SimulationConfig } from "@leaguerift/domain/bp-simulation";
import { SimulationBoard } from "./SimulationBoard";
import { SimulationSetup } from "./SimulationSetup";
import { defaultSimulationConfig, nextSoloGame, readSoloSimulation, soloStorageKey, submitSoloChampion, undoSoloChampion, type SoloSimulationState } from "./soloState";
import "./BpSimulator.css";

export function BpSimulatorPage() {
  const [config, setConfig] = useState<SimulationConfig>(defaultSimulationConfig);
  const [state, setState] = useState<SoloSimulationState | undefined>(() => {
    try { return readSoloSimulation(sessionStorage.getItem(soloStorageKey)); } catch { return undefined; }
  });
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      if (state) sessionStorage.setItem(soloStorageKey, JSON.stringify(state));
    } catch {
      // 浏览器受限时允许继续单人模拟。
    }
  }, [state]);

  function change(action: (s: SoloSimulationState) => SoloSimulationState) {
    if (!state) return;
    try { setState(action(state)); setError(""); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  const draft = state ? simulationDraft(state.config, state.actions, state.gameNo) : undefined;
  return <section className="page active bp-simulator">
    <header>
      <h2>BP 模拟</h2>
      <p>单人练习阵容禁用与选择，支持常规与全局 BP 规则。</p>
    </header>
    <SimulationSetup config={config} onChange={setConfig}/>
    <div className="bp-sim-actions">
      <button onClick={() => { setState({ config, actions: [], gameNo: 1 }); setError(""); }}>{state ? "按当前配置重新开始" : "开始单人模拟"}</button>
      {state && <button disabled={!state.actions.some((a) => a.gameNo === state.gameNo)} onClick={() => change(undoSoloChampion)}>撤销上一步</button>}
      {draft?.phase === "COMPLETE" && state && state.gameNo < 5 && <button onClick={() => change(nextSoloGame)}>开始下一局</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {draft && <SimulationBoard key={`solo:${state!.gameNo}`} draft={draft} canSubmit onSubmit={(id) => change((s) => submitSoloChampion(s, id))}/>}
  </section>;
}
