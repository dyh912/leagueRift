import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { useState } from "react";
import { reportStatCoverage } from "./statCoverage";
import { championName, matchGoldK, damageNumber } from "../../../game-data";
import { normalizeClassicParticipant } from "../classic/model/normalizeClassicParticipant";
import { number, statRows, type DetailPlayer } from "./MatchDetailShared";

export function StatsTable({ participants, championNames }: {
  participants: DetailPlayer[];
  championNames?: ReadonlyMap<number, string>;
}) {
  const [filter, setFilter] = useState("");
  const normalizedParticipants = participants.map(normalizeClassicParticipant);
  normalizedParticipants.forEach((player) => reportStatCoverage(player.stats, statRows.map(([key]) => key)));
  const rows = statRows.filter(([, label]) => label.includes(filter.trim()));
  return <div className="stats-view">
    <input className="detail-search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="筛选数据项"/>
    <div className="detail-table-wrap"><table className="detail-stats-table">
       <thead><tr><th>数据</th>{normalizedParticipants.map((player) => <th key={player.participantId}><ChampionAssetImage id={player.championId} title={championName(player.championId, championNames)}/></th>)}</tr></thead>
       <tbody>{rows.map(([key, label]) => <tr key={key}><th>{label}</th>{normalizedParticipants.map((player) => {
         const value = number(player.stats[key]);
         return <td key={player.participantId}>{key === "goldEarned" ? matchGoldK(value) : damageNumber(value)}</td>;
      })}</tr>)}</tbody>
    </table></div>
  </div>;
}
