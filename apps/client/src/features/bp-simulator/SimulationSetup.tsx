import { simulationModeLabels, type SimulationConfig, type SimulationMode } from "@leaguerift/domain/bp-simulation";
export function SimulationSetup({ config, onChange }: { config: SimulationConfig; onChange(value: SimulationConfig): void }) {
  return <fieldset className="bp-sim-setup"><legend>模拟规则</legend>
    <label>BP 模式<select value={config.mode} onChange={e => onChange({ ...config, mode: e.target.value as SimulationMode, allowMirror: false })}>
      {Object.entries(simulationModeLabels).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
    </select></label>
    {config.mode === "SOLO_APP_BP" && <label>每方 Ban 数量<select value={config.banCount} onChange={e => onChange({ ...config, banCount: Number(e.target.value) as 1 | 3 | 5 })}>
      {[1, 3, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>}
    {config.mode.startsWith("SOLO") && <label className="bp-sim-checkbox"><input type="checkbox" checked={config.allowMirror}
      onChange={e => onChange({ ...config, allowMirror: e.target.checked })}/>允许双方选择同一英雄</label>}
    <p>{config.mode === "FIVE_V_FIVE_STANDARD_BP" ? "标准两阶段征召：3 Ban → 3 Pick → 2 Ban → 2 Pick。" : config.mode === "FIVE_V_FIVE_GLOBAL_BP" ? "双方各5 Ban后交替Pick；下一局继承之前模拟局的已选英雄。" : "双方交替操作；单人模拟可控制红蓝双方。"}</p>
  </fieldset>;
}
