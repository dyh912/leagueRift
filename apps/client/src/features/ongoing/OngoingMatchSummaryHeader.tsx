import type { GameDataMetadata, MatchRosterPlayer, PerkMetadata, RecentMatch } from "@leaguerift/game-bridge";
import { ChampionIcon } from "../../shared/assets/ChampionIcon";
import { LiveMatchList } from "../matches/LiveMatchList";
import type { OngoingMatchHistoryItemVM } from "./matchHistorySummaryVm";

/** 实时对局预览使用独立外层容器；战绩历史页保留原有卡片结构。 */
export function OngoingMatchSummaryHeader({ item, match, metrics, metadata, championNames, onOpenPlayer }: {
  item: OngoingMatchHistoryItemVM;
  match?: RecentMatch;
  metrics: { kda: string; damage: string; cs: string; duration: string };
  metadata: {
    items: ReadonlyMap<number, GameDataMetadata>;
    perks: ReadonlyMap<number, PerkMetadata>;
    spells: ReadonlyMap<number, GameDataMetadata>;
    augments: ReadonlyMap<number, unknown>;
  };
  championNames?: ReadonlyMap<number, string>;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
}) {
  const customResult = item.tone === "neutral" || match?.isCherrySubteam;
  if (match) return <div className={`ongoing-match-detail-card ${customResult ? "has-custom-result" : ""}`}>
    <LiveMatchList matches={[match]} expanded championNames={championNames}
      items={metadata.items} perks={metadata.perks} spells={metadata.spells} augments={metadata.augments}
      highlightPuuid={item.participantPuuid} onOpenPlayer={onOpenPlayer}/>
    {customResult && <strong className="ongoing-match-detail-custom-result">{match.isCherrySubteam ? `第 ${match.subteamPlacement ?? "?"} 名` : item.resultText}</strong>}
  </div>;
  return <header className={`ongoing-match-detail-fallback ${item.tone}`}>
    <div className="ongoing-match-detail-player">
      <ChampionIcon championId={item.championId} size={54} title={item.championName}/>
      <strong>{item.resultText}</strong>
    </div>
    <div className="ongoing-match-detail-metrics">
      <div><strong>{metrics.kda}</strong><span>KDA</span></div>
      <div><strong>{metrics.damage}</strong><span>伤害</span></div>
      <div><strong>{metrics.cs}</strong><span>补兵</span></div>
    </div>
    <span className="ongoing-match-detail-fallback-roster">暂无完整阵容数据</span>
    <div className="ongoing-match-detail-fallback-meta">{item.queueName} · {metrics.duration} · {item.timeText} · 游戏 #{item.gameId}</div>
  </header>;
}
