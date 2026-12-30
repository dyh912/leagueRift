import { useCallback, useEffect, useRef, useState } from "react";
import { useGameData } from "../GameDataStore";
import { loadChampionDetail } from "../champions/championDetailLoader";
import type { ChampionAbilitySlot, ChampionDetailResult } from "../champions/championDetail.types";
import type { GameDataDensity, RichGameDataVM } from "./gameDataDisplay.types";
import { GameDataDisplay, RichGameDataCard } from "./GameDataDisplay";

export function ChampionAbilityDisplay({ championId, slot, density = "summary", showName = false, className }: {
  championId: number; slot: ChampionAbilitySlot; density?: GameDataDensity; showName?: boolean; className?: string;
}) {
  const snapshot = useGameData();
  const [result, setResult] = useState<ChampionDetailResult>();
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);
  const loadedKey = useRef<string | undefined>(undefined);
  const load = useCallback(() => {
    const key = `${snapshot.version}:${championId}`;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    const id = ++requestId.current;
    setLoading(true);
    void loadChampionDetail(championId).then((next) => { if (id === requestId.current) { setResult(next); setLoading(false); } });
  }, [championId, snapshot.version]);
  useEffect(() => { requestId.current++; loadedKey.current = undefined; setResult(undefined); setLoading(false); if (showName || density === "detail") load(); return () => { requestId.current++; loadedKey.current = undefined; }; }, [load, showName, density]);
  const ability = slot === "P" ? result?.metadata?.detail.passive : result?.metadata?.detail.abilities.find((entry) => entry.slot === slot);
  const vm: RichGameDataVM = { id: championId, name: ability?.name ?? `${slot} 技能`, iconCandidates: ability?.iconCandidates ?? [],
    description: ability?.description, source: "lcu", gameVersion: snapshot.version,
    missingReason: result?.missingReason ?? (ability ? ability.description ? undefined : "DESCRIPTION_NOT_FOUND" : "ABILITY_DETAIL_NOT_LOADED") };
  return <><GameDataDisplay vm={vm} density={density} className={className} iconLabel={`${championId} ${slot}`} onOpen={load}
    content={<RichGameDataCard vm={vm} meta={<>
      <span>{slot}</span>{loading && <span>正在加载技能资料…</span>}
      {ability?.cooldowns?.length ? <span>冷却：{ability.cooldowns.join(" / ")} 秒</span> : null}
      {ability?.costs?.length ? <span>消耗：{ability.costs.join(" / ")}</span> : null}
      {ability?.range && <span>范围：{ability.range}</span>}
    </>}/>}/>{showName && <span>{ability?.name ?? `${slot} 技能资料暂不可用`}</span>}</>;
}
