import { useEffect, useState } from "react";
import { clearGameDataAssetCache, readGameAssetCacheMetrics, type GameAssetCacheMetrics } from "../../game-data/gameAssetCacheBridge";
import { SettingsActionRow } from "../SettingsControls";

export function GameAssetCacheSettings({ onNotice }: { onNotice: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [metrics, setMetrics] = useState<GameAssetCacheMetrics>();
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let active = true;
    const update = () => { void readGameAssetCacheMetrics().then((value) => { if (active) setMetrics(value); }).catch(() => undefined); };
    update();
    const timer = window.setInterval(update, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  async function clear() {
    if (!window.confirm("清理英雄、装备和技能图片缓存？下次使用时将重新加载。")) return;
    setBusy(true);
    try { await clearGameDataAssetCache(); onNotice("本机图片缓存已清理"); }
    catch (error) { onNotice(`资源缓存清理失败：${String(error)}`); }
    finally { setBusy(false); }
  }
  return <>
    <SettingsActionRow title="LOL 图片缓存" description="清理本机按游戏版本保存的英雄、装备、技能与符文图片。" actions={<button type="button" className="settings-danger-button" disabled={busy} onClick={() => void clear()}>{busy ? "清理中" : "清理"}</button>}/>
    {import.meta.env.DEV && metrics && <output aria-label="资源缓存聚合指标">Memory {metrics.memoryHit} · Disk {metrics.diskHit} · LCU {metrics.lcuHit} · CDragon {metrics.cdragonHit} · 失败 {metrics.fallbackFailure}</output>}
  </>;
}
