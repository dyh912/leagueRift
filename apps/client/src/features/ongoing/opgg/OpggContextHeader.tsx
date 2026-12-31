import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { formatOpggPercent, formatOpggTier, opggChampionName } from "./opggAssistantModel";
import { opggModeLabel } from "./opggModeResolver";
import { opggPositionLabel } from "./opggPositionResolver";
import type { OpggChampionAssistantVM, OpggRequestContext } from "./opggAssistant.types";

export function OpggContextHeader({
  status,
  following,
  context,
  data,
  championNames,
}: {
  status: string;
  following: boolean;
  context?: OpggRequestContext;
  data?: OpggChampionAssistantVM;
  championNames?: ReadonlyMap<number, string>;
}) {
  const championId = context?.championId || data?.champion.id;
  const name = championId ? opggChampionName(championId, championNames) : "尚未选择英雄";
  return <header className="opgg-assistant-header">
    <div className="opgg-assistant-header__identity">
      {championId ? <ChampionAssetImage className="opgg-assistant-header__portrait" id={championId} alt=""/> : <div className="opgg-assistant-header__portrait opgg-assistant-header__portrait--empty">?</div>}
      <div className="opgg-assistant-header__title">
        <h2>{name}</h2>
        {context && <p>{opggModeLabel(context.mode)}{context.mode === "ranked" && ` · ${opggPositionLabel(context.position)}`}{data?.champion.sampleSize ? ` · ${data.champion.sampleSize.toLocaleString("zh-CN")} 场` : ""}</p>}
      </div>
    </div>
    <div className="opgg-assistant-header__stats">
      {context?.mode !== "hextech_aram" && <>
      <div><span>Tier</span><strong>{formatOpggTier(data?.champion.tier)}</strong></div>
      <div><span>胜率</span><strong>{formatOpggPercent(data?.champion.winRate)}</strong></div>
      <div><span>登场率</span><strong>{formatOpggPercent(data?.champion.pickRate)}</strong></div>
      <div><span>禁用率</span><strong>{formatOpggPercent(data?.champion.banRate)}</strong></div>
      </>}
      {context?.mode === "arena" && <><div><span>平均排名</span><strong>{data?.champion.averagePlace?.toFixed(2) ?? "—"}</strong></div><div><span>第一名率</span><strong>{formatOpggPercent(data?.champion.firstPlaceRate)}</strong></div></>}
      {context?.mode === "hextech_aram" && <span>独立海克斯强化推荐</span>}
    </div>
    <div className="opgg-assistant-header__follow">
      <span className={`opgg-assistant-status-dot${following ? " is-connected" : ""}`} aria-hidden="true"/>
      {status}
    </div>
  </header>;
}
