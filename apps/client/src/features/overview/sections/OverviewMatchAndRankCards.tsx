import type { LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import {
  championName,
  hasPositiveAugmentIds,
  kdaRatio,
  matchDate,
  queueName,
  rankedEmblem,
  rankedTierName,
} from "../../../game-data";
import { GameAssetImage } from "../../game-data/GameAssetImage";
import { getItemIconCandidates, getPerkIconCandidates, getSpellIconCandidates } from "../../game-data/gameData.assets";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import { ArenaAugmentStrip } from "../../matches/arena/ArenaAugmentStrip";
import { isArenaMatch } from "../../matches/arena/resolveArenaAugments";
import {
  championLevel,
  csPerMinute,
  formatMatchDuration,
  formatRecentMatchDate,
  formatRelativeMatchTime,
  rosterChampionIds,
} from "./overviewHelpers";

// 概览页近期对局行、双方阵容条与排位段位卡片组件。
export function RecentOverviewMatch({
  match,
  championNames,
  onOpenDetail,
}: {
  match: RecentMatch;
  championNames?: ReadonlyMap<number, string>;
  onOpenDetail: (gameId: string) => void;
}) {
  const queueLabel = queueName(match);
  const relativeTime = formatRelativeMatchTime(match.startedAt);
  const matchTime = formatRecentMatchDate(match.startedAt);
  const arenaMatch = isArenaMatch(match);
  const hasAugmentIds = hasPositiveAugmentIds(match.augmentIds);
  const hextechAram = match.queueId === 2400
    || ((match.mapId === 12 || match.gameMode.toUpperCase() === "ARAM") && hasAugmentIds);
  const hasAugments = (arenaMatch || hextechAram) && hasAugmentIds;
  const runeIds = hasAugments ? [] : [match.perkIds[0], match.primaryStyleId || match.perkIds[1]]
    .filter((id): id is number => Boolean(id));
  const runeIcons = runeIds
    .map((runeId) => getPerkIconCandidates(runeId))
    .filter((candidates) => candidates.length > 0);
  const hasPrimaryLoadout = hasAugments || runeIcons.length > 0;
  return <button
    className={`rift-overview-match-row ${match.win ? "win" : "loss"}`}
    type="button"
    onClick={() => onOpenDetail(match.gameId)}
  >
    <span className="rift-overview-match-top">
      <strong className="rift-overview-match-result">{match.win ? "胜利" : "失败"}</strong>
      <span className="rift-overview-match-mode">{queueLabel}</span>
      <span>{formatMatchDuration(match.durationSeconds)}</span>
      <time dateTime={matchDate(match.startedAt).toISOString()} title={matchTime}>{relativeTime}</time>
    </span>
    <span className={`rift-overview-match-body ${hasPrimaryLoadout ? "" : "no-runes"}`}>
      <span className="rift-overview-match-hero">
        <ChampionAssetImage
          className="rift-overview-match-champion"
          id={match.championId}
          alt={championName(match.championId, championNames)}
          loading="lazy"
        />
        <b>{championLevel(match)}</b>
      </span>
      <span className="rift-overview-match-loadout" aria-label={hasAugments ? "斗魂强化和召唤师技能" : runeIcons.length ? "天赋和召唤师技能" : "召唤师技能"}>
        {hasAugments
          ? <ArenaAugmentStrip augmentIds={match.augmentIds} size="overview" className="rift-overview-augments"/>
          : runeIcons.length > 0 && <span className="rift-overview-runes">
          {runeIcons.map((candidates, index) => (
            <GameAssetImage key={`${match.gameId}-rune-${index}`} candidates={candidates} alt="" loading="lazy" />
          ))}
        </span>}
        <span className="rift-overview-spells">
          {Array.from({ length: 2 }, (_, index) => {
            const spellId = match.spellIds[index];
            return spellId
              ? <GameAssetImage key={`${match.gameId}-spell-${index}`} candidates={getSpellIconCandidates(spellId)} alt="" loading="lazy" />
              : <i key={`${match.gameId}-spell-${index}`} />;
          })}
        </span>
      </span>
      <span className="rift-overview-items" aria-label="装备">
        {Array.from({ length: 7 }, (_, index) => {
          const itemId = match.itemIds[index];
          return itemId
            ? <GameAssetImage key={`${match.gameId}-item-${index}`} candidates={getItemIconCandidates(itemId)} alt="" loading="lazy" />
            : <i key={`${match.gameId}-item-${index}`} />;
        })}
      </span>
      <span className="rift-overview-match-score">
        <strong>{match.kills}<i>/</i>{match.deaths}<i>/</i>{match.assists}</strong>
        <em>{kdaRatio(match)}KDA</em>
      </span>
      <span className="rift-overview-match-metrics">
        <em>参团率:{match.killParticipation}%</em>
        <em>伤害占比:{match.damageShare}%</em>
        <em>补刀数:{match.creepScore}({csPerMinute(match)}/分)</em>
      </span>
      <span className="rift-overview-rosters" aria-label="双方阵容">
        <RosterLine ids={rosterChampionIds(match, "ally")} championNames={championNames} />
        <RosterLine ids={rosterChampionIds(match, "enemy")} championNames={championNames} />
      </span>
    </span>
  </button>;
}

function RosterLine({
  ids,
  championNames,
}: {
  ids: number[];
  championNames?: ReadonlyMap<number, string>;
}) {
  return <span>
    {Array.from({ length: 5 }, (_, index) => {
      const championId = ids[index];
      return championId
        ? <ChampionAssetImage
            key={`${championId}-${index}`}
            id={championId}
            alt={championName(championId, championNames)}
            loading="lazy"
          />
        : <i key={`empty-${index}`} />;
    })}
  </span>;
}

export function RankCard({
  title,
  entry,
  onOpenHistory,
}: {
  title: string;
  entry?: LeagueSnapshot["ranked"][number];
  onOpenHistory: () => void;
}) {
  const games = entry ? entry.wins + entry.losses : 0;
  const winRate = games ? Math.round((entry!.wins / games) * 100) : 0;
  return <article className="rift-rank-card">
    <span>{title}</span>
    <div className="rift-rank-emblem">
      {entry && rankedEmblem(entry.tier)
        ? <img src={rankedEmblem(entry.tier)} alt={`${title}段位`} />
        : <b>未定级</b>}
    </div>
    <strong>{entry ? rankedTierName(entry.tier) : "暂无数据"}</strong>
    <p>{entry ? `${entry.division} · ${entry.leaguePoints} LP` : "等待客户端同步"}</p>
    {entry?.previousSeasonHighestTier && <small className="rift-rank-previous-high">
      上赛季最高 {rankedTierName(entry.previousSeasonHighestTier)}{entry.previousSeasonHighestDivision ? ` ${entry.previousSeasonHighestDivision}` : ""}
    </small>}
    <dl>
      <div><dt>胜率</dt><dd>{games ? `${winRate}%` : "-"}</dd></div>
      <div><dt>总场</dt><dd>{games || "-"}</dd></div>
    </dl>
    <button className="rift-rank-history-link" type="button" onClick={onOpenHistory}>
      查看历届段位 <span aria-hidden="true">›</span>
    </button>
  </article>;
}
