import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import type { GameDataMetadata } from "@leaguerift/game-bridge";
import { damageNumber, matchGoldK } from "../../../../game-data";
import { itemDetailVM } from "../../../game-data/display/gameDataDisplay.vm";
import { ItemDetailCard, ItemDisplay } from "../../../game-data/display/ItemDisplay";
import { useGameData } from "../../../game-data/GameDataStore";
import { ChampionAssetImage, LolAssetImage } from "../../../game-data/LolAssetImage";
import {
  buildMatchBuildViewModel,
  type MatchBuildViewModel,
} from "../../roleQuestReward";
import { RoleQuestRewardHover } from "../../RoleQuestTooltip";
import type { DetailPlayer, Json } from "./constantsAndTypes";
import { number, playerName, radarPoints } from "./dataHelpers";

// 单局详情图标、悬浮提示、装备槽位与六维雷达图组件。
export function ObjectiveIcon({ type }: { type: "tower" | "dragon" | "baron" | "inhibitor" | "herald" }) {
  const paths = {
    tower: "M7 2h10l-1 4h2v4h-2v10H8V10H6V6h2L7 2Zm4 8v7h2v-7h-2Z",
    dragon: "M3 13c5-1 5-7 9-9 0 4 4 3 8 2-2 3-1 5 1 7-4 0-5 2-6 7-3-2-6-5-12-7Z",
    baron: "M4 18c1-7 3-11 8-14 5 3 7 7 8 14l-4-3-4 5-4-5-4 3Zm6-8 2 3 2-3-2-2-2 2Z",
    inhibitor: "M12 2 20 8l-3 11H7L4 8l8-6Zm0 4-4 4 2 6h4l2-6-4-4Z",
    herald: "M3 12 7 4l5 3 5-3 4 8-4 8-5-3-5 3-4-8Zm6 0 3 2 3-2-3-2-3 2Z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[type]}/></svg>;
}

export function HoverCard({ children, content, label }: {
  children: ReactNode;
  content: ReactNode;
  label: string;
}) {
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const show = (element: HTMLElement) => {
    const bounds = element.getBoundingClientRect();
    const width = Math.min(390, window.innerWidth - 24);
    const left = Math.min(window.innerWidth - width - 12, Math.max(12, bounds.left));
    const estimatedHeight = 260;
    const top = bounds.bottom + estimatedHeight > window.innerHeight
      ? Math.max(12, bounds.top - estimatedHeight - 8)
      : bounds.bottom + 8;
    setPosition({ left, top });
  };
  return <span
    className="game-data-hover"
    tabIndex={0}
    aria-label={label}
    onMouseEnter={(event) => show(event.currentTarget)}
    onMouseLeave={() => setPosition(undefined)}
    onFocus={(event) => show(event.currentTarget)}
    onBlur={() => setPosition(undefined)}
  >
    {children}
    {position && createPortal(
      <aside className="game-data-tooltip" style={position} role="tooltip">{content}</aside>,
      document.body,
    )}
  </span>;
}

export function ItemTooltip({ item, items, itemId }: { item: Json | undefined; items: ReadonlyMap<number, Json>; itemId?: number }) {
  const snapshot = useGameData();
  return <ItemDetailCard vm={itemDetailVM(number(item?.id) || number(itemId), item as GameDataMetadata | undefined, items, snapshot)}/>;
}

export function ItemIcon({ itemId, items, footer }: { itemId: number; items: ReadonlyMap<number, Json>; footer?: ReactNode }) {
  return <><ItemDisplay id={itemId} items={items}/>{footer}</>;
}

export function BuildItemSlots({ build, items, showRoleQuest = true, reserveRoleQuest = false }: {
  build: MatchBuildViewModel;
  items: ReadonlyMap<number, Json>;
  showRoleQuest?: boolean;
  reserveRoleQuest?: boolean;
}) {
  return <>
    {build.normalItems.map((slot) => slot.category === "empty"
      ? <i key={`empty-${slot.slotIndex}`} title="装备槽为空"/>
      : <ItemIcon itemId={slot.itemId} items={items} key={`${slot.slotIndex}-${slot.itemId}`}/>)}
    {build.trinket
      ? <ItemIcon itemId={build.trinket.itemId} items={items} key={`trinket-${build.trinket.slotIndex}-${build.trinket.itemId}`}/>
      : <i key="trinket-empty" title="饰品槽为空"/>}
    {build.extraSlots.map((slot) => <ItemIcon
      itemId={slot.itemId}
      items={items}
      key={`extra-${slot.slotIndex}-${slot.itemId}`}
    />)}
    {showRoleQuest && build.roleQuestReward && <RoleQuestRewardHover reward={build.roleQuestReward}>
      <LolAssetImage kind="item" id={build.roleQuestReward.itemId}
        className={`role-quest-item role-quest-reward-icon role-quest-kind-${build.roleQuestReward.kind} ${build.roleQuestReward.kind === "support" ? "support-control-ward" : ""}`}
        metadataIcon={build.roleQuestReward.iconUrl}
        alt={build.roleQuestReward.name}
      />
    </RoleQuestRewardHover>}
    {showRoleQuest && !build.roleQuestReward && build.roleBoundItem && <ItemIcon
      itemId={build.roleBoundItem.itemId}
      items={items}
      key={`role-bound-${build.roleBoundItem.slotIndex}-${build.roleBoundItem.itemId}`}
    />}
    {showRoleQuest && !build.roleQuestReward && !build.roleBoundItem && reserveRoleQuest && <i
      className="role-quest-empty"
      title="当前对局未返回分路任务槽数据"
    />}
  </>;
}

export function ContextualItemIcon({
  itemId,
  items,
  position,
  matchId,
  gameVersion,
  participant,
  source,
  showRoleQuest = true,
}: {
  itemId: number;
  items: ReadonlyMap<number, Json>;
  position?: string;
  matchId?: string;
  gameVersion?: string;
  participant?: string;
  source: string;
  showRoleQuest?: boolean;
}) {
  const build = buildMatchBuildViewModel({
    itemSlots: [{ itemId, slotIndex: 0 }],
    items,
    position,
    matchId,
    gameVersion,
    participant,
    source,
    logUnresolved: false,
  });
  if (showRoleQuest && build.roleQuestReward) {
    return <RoleQuestRewardHover reward={build.roleQuestReward}>
      <LolAssetImage kind="item" id={build.roleQuestReward.itemId}
        className={`role-quest-item role-quest-reward-icon role-quest-kind-${build.roleQuestReward.kind}`}
        metadataIcon={build.roleQuestReward.iconUrl}
        alt={build.roleQuestReward.name}
      />
    </RoleQuestRewardHover>;
  }
  return <ItemIcon itemId={itemId} items={items}/>;
}

export function PlayerRadar({ player, team }: { player: DetailPlayer; team: DetailPlayer[] }) {
  const teamKills = team.reduce((sum, member) => sum + number(member.stats.kills), 0);
  const valuesFor = (member: DetailPlayer) => {
    const stats = member.stats;
    return [
      number(stats.totalDamageDealtToChampions),
      number(stats.goldEarned),
      number(stats.totalMinionsKilled) + number(stats.neutralMinionsKilled),
      (number(stats.kills) + number(stats.assists)) / Math.max(1, number(stats.deaths)),
      (number(stats.kills) + number(stats.assists)) / Math.max(1, teamKills) * 100,
      number(stats.visionScore),
    ];
  };
  const labels = ["伤害", "金币", "补刀", "KDA", "参团率", "视野"];
  const playerValues = valuesFor(player);
  const averages = playerValues.map((_, index) =>
    team.reduce((sum, member) => sum + valuesFor(member)[index], 0) / Math.max(1, team.length));
  const maximums = playerValues.map((_, index) =>
    Math.max(1, ...team.map((member) => valuesFor(member)[index]), playerValues[index], averages[index]));
  const normalizedPlayer = playerValues.map((value, index) => value / maximums[index]);
  const normalizedAverage = averages.map((value, index) => value / maximums[index]);
  const format = (value: number, index: number) => index === 0
    ? damageNumber(value)
    : index === 3
      ? value.toFixed(2)
      : index === 4
        ? `${Math.round(value)}%`
        : index === 1 ? matchGoldK(value) : Math.round(value).toLocaleString("en-US");
  return <div className="player-radar">
    <header><ChampionAssetImage id={number(player.championId)} alt=""/><div><strong>{playerName(player)}</strong><span>个人表现与队伍平均</span></div></header>
    <div className="radar-legend"><span className="player">个人</span><span className="average">队伍平均</span></div>
    <svg viewBox="0 0 224 224" role="img" aria-label={`${playerName(player)}六维表现`}>
      {[.25, .5, .75, 1].map((level) => <polygon className="radar-grid" points={radarPoints(Array(6).fill(level), 78)} key={level}/>)}
      {Array.from({ length: 6 }, (_, index) => <line x1="112" y1="112" x2={radarPoints(Array.from({ length: 6 }, (_, item) => item === index ? 1 : 0), 78).split(" ")[index].split(",")[0]} y2={radarPoints(Array.from({ length: 6 }, (_, item) => item === index ? 1 : 0), 78).split(" ")[index].split(",")[1]} key={index}/>)}
      <polygon className="radar-average" points={radarPoints(normalizedAverage, 78)}/>
      <polygon className="radar-player" points={radarPoints(normalizedPlayer, 78)}/>
      {labels.map((label, index) => {
        const angle = -Math.PI / 2 + index * Math.PI * 2 / labels.length;
        return <text x={112 + Math.cos(angle) * 101} y={116 + Math.sin(angle) * 96} textAnchor="middle" key={label}>{label}</text>;
      })}
    </svg>
    <div className="radar-values">{labels.map((label, index) => <span key={label}><b>{label}</b><em>{format(playerValues[index], index)}</em><small>均 {format(averages[index], index)}</small></span>)}</div>
  </div>;
}
