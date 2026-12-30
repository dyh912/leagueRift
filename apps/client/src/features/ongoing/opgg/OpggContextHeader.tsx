import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import type { CurrentGameSnapshot } from "@leaguerift/game-bridge";
import { championName } from "../../../game-data";
import { formatOpggPercent } from "./opggAssistantModel";
import { opggModeLabel } from "./opggModeResolver";
import { opggPositionLabel } from "./opggPositionResolver";
import type { OpggChampionAssistantVM, OpggRequestContext } from "./opggAssistant.types";

export function OpggContextHeader({
  snapshot,
  context,
  data,
  championNames,
}: {
  snapshot?: CurrentGameSnapshot;
  context?: OpggRequestContext;
  data?: OpggChampionAssistantVM;
  championNames?: ReadonlyMap<number, string>;
}) {
  const championId = context?.championId || data?.champion.id;
  const name = championId ? championName(championId, championNames) : "尚未选择英雄";
  return <header className="opgg-assistant-header">
    <div className="opgg-assistant-header__identity">
      {championId ? <ChampionAssetImage className="opgg-assistant-header__portrait" id={championId} alt=""/> : <div className="opgg-assistant-header__portrait opgg-assistant-header__portrait--empty">?</div>}
      <div className="opgg-assistant-header__title">
        <span className="opgg-assistant-eyebrow">OP.GG CHAMPION ASSISTANT</span>
        <h2>{name}</h2>
        <p>{context?.mode ? `${opggModeLabel(context.mode)} · ${opggPositionLabel(context.position)}` : "选择英雄后自动加载 OP.GG 推荐"}</p>
      </div>
    </div>
    <div className="opgg-assistant-header__stats">
      {context?.mode !== "hextech_aram" && <>
      <div><span>Tier</span><strong>{data?.champion.tier ? `T${data.champion.tier}` : "—"}</strong></div>
      <div><span>胜率</span><strong>{formatOpggPercent(data?.champion.winRate)}</strong></div>
      <div><span>登场率</span><strong>{formatOpggPercent(data?.champion.pickRate)}</strong></div>
      <div><span>Ban率</span><strong>{formatOpggPercent(data?.champion.banRate)}</strong></div>
      </>}
      {context?.mode === "arena" && <><div><span>平均排名</span><strong>{data?.champion.averagePlace?.toFixed(2) ?? "—"}</strong></div><div><span>第一名率</span><strong>{formatOpggPercent(data?.champion.firstPlaceRate)}</strong></div></>}
      {context?.mode === "hextech_aram" && <span>独立海克斯强化推荐</span>}
    </div>
    <div className="opgg-assistant-header__follow">
      <span className={`opgg-assistant-status-dot${snapshot ? " is-connected" : ""}`} aria-hidden="true"/>
      {snapshot?.phase === "champ-select" ? "正在跟随英雄选择" : snapshot ? "当前未处于选人阶段" : "等待连接英雄联盟客户端"}
    </div>
  </header>;
}
