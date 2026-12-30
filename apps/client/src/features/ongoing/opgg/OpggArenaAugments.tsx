import { useState } from "react";
import { AugmentDisplay } from "../../game-data/display/AugmentDisplay";
import { useGameData } from "../../game-data/GameDataStore";
import { augmentDetailVM } from "../../game-data/display/gameDataDisplay.vm";
import { compactNumber } from "../../../game-data";
import { formatOpggPercent } from "./opggAssistantModel";
import type { OpggAugmentBuild, OpggKiwiAugment } from "./opggAssistant.types";

export function OpggArenaAugments({ builds = [], kiwi = [] }: { builds?: OpggAugmentBuild[]; kiwi?: OpggKiwiAugment[] }) {
  const [expanded, setExpanded] = useState(false);
  const gameData = useGameData();
  if (!builds.length && !kiwi.length) return null;
  return <section className="opgg-assistant-card opgg-augment-card opgg-assistant-wide">
    <header className="opgg-assistant-card__heading"><h3>强化符文推荐</h3><button type="button" onClick={() => setExpanded((value) => !value)}>{expanded ? "收起" : "查看全部"}</button></header>
    {kiwi.length > 0 && <p className="opgg-assistant-muted">OP.GG 独立海克斯强化评分；数据源未提供胜率和样本数，也未提供该模式的独立英雄构筑统计。</p>}
    <div className="opgg-augment-grid">{Array.from(new Set(builds.map((build) => build.rarity))).map((rarity) => {
      const group = builds.filter((build) => build.rarity === rarity);
      return group.length > 0 && <div key={rarity}><h4>{augmentDetailVM(group[0].ids[0], undefined, gameData).rarity ?? `品质组 ${rarity}`}</h4>{(expanded ? group : group.slice(0, 5)).map((build) => <div className="opgg-augment-row" key={build.ids.join("-")}>
        <AugmentDisplay id={build.ids[0]} className="opgg-build-icon"/><strong>{gameData.augments[build.ids[0]]?.name ?? `强化 ${build.ids[0]}`}</strong>
        <span><b>{formatOpggPercent(build.winRate)}</b><small>选择率 {formatOpggPercent(build.pickRate)} · {compactNumber(build.play)} 场</small></span>
      </div>)}</div>;
    })}{(expanded ? kiwi : kiwi.slice(0, 6)).map((entry) => <div className="opgg-augment-row" key={entry.id}>
      <AugmentDisplay id={entry.id} className="opgg-build-icon"/><strong>{gameData.augments[entry.id]?.name ?? `强化 ${entry.id}`}</strong>
      <span><b>评分 {entry.performance ?? "—"}</b><small>热度 {entry.popular ?? "—"} · Tier {entry.tier ?? "—"}</small></span>
    </div>)}</div>
  </section>;
}
