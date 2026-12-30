import { ItemDisplay } from "../game-data/display/ItemDisplay";
import { SummonerSpellDisplay } from "../game-data/display/SummonerSpellDisplay";
import { RunePageSummaryPopover } from "../game-data/display/RunePageSummaryPopover";
import { showOrdinaryPerks } from "../game-data/display/gameDataModeRules";
import { LolAssetImage } from "../game-data/LolAssetImage";
import { ChampionAssetImage } from "../game-data/LolAssetImage";
import type { ImgHTMLAttributes } from "react";
import { useMemo } from "react";
import type {
  GameDataMetadata,
  MatchRosterPlayer,
  MatchRosterTeam,
  RecentMatch,
} from "@leaguerift/game-bridge";
import {
  championName,
  damageNumber,
  durationLabel,
  kdaRatio,
  positionIcon,
  positionName,
  positiveAugmentIds,
} from "../../game-data";
import { RoleQuestRewardHover } from "./RoleQuestTooltip";
import { ArenaAugmentStrip } from "./arena/ArenaAugmentStrip";
import { isArenaMatch } from "./arena/resolveArenaAugments";
import {
  buildMatchBuildViewModel,
  type ItemSlotViewModel,
} from "./roleQuestReward";
import {
  resolveMatchDisplayPosition,
} from "../../shared/match/position/MatchPositionResolver";
import { Badge, Skeleton } from "../../ui/primitives";
import { orderMatchParticipants } from "./MatchParticipantOrdering";
import { MatchHighlightTags } from "./tags/MatchHighlightTags";
import { MatchEquipmentLine } from "./tags/MatchEquipmentLine";
import {
  isArena3x6Context,
  isEntertainmentMatchContext,
  isHextechAramContext,
  matchEndedAgoLabel,
  matchMapDisplayName,
  matchModeDisplayName,
  shouldShowCreepScoreContext,
} from "./matchDisplayRules";

function LazyImage(props: ImgHTMLAttributes<HTMLImageElement>) {
  return <img
    loading="lazy"
    decoding="async"
    {...props}
    onError={(event) => {
      event.currentTarget.classList.add("image-error");
      props.onError?.(event);
    }}
  />;
}

function number(value: unknown): number {
  if (value === "" || value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function percentText(value: number): string {
  const normalized = Math.abs(value) <= 1 ? value * 100 : value;
  return `${Math.round(normalized)}%`;
}

function rosterParticipantId(player: MatchRosterPlayer): number {
  return number(player.participantId);
}

function rosterSubteamPlacement(player: MatchRosterPlayer): number | undefined {
  const placement = number(player.subteamPlacement);
  return placement > 0 ? placement : undefined;
}

function rosterTeamIdentifier(player: MatchRosterPlayer, index: number): string {
  if (player.teamIdentifier) return player.teamIdentifier;
  if (player.playerSubteamId !== undefined) return `CHERRY-${player.playerSubteamId}`;
  if (player.teamId !== undefined) return `TEAM-${player.teamId}`;
  return `CHERRY-UNKNOWN-${index}`;
}

function sortArenaPreviewTeams(left: MatchRosterTeam, right: MatchRosterTeam): number {
  return (left.subteamPlacement ?? 999) - (right.subteamPlacement ?? 999)
    || (left.playerSubteamId ?? 999) - (right.playerSubteamId ?? 999)
    || left.teamIdentifier.localeCompare(right.teamIdentifier);
}

function arenaPreviewTeamsFor(match: RecentMatch, players: MatchRosterPlayer[]): MatchRosterTeam[] {
  if (match.arenaTeams?.length) {
    return match.arenaTeams
      .map((team) => ({
        ...team,
        players: [...team.players].sort((left, right) =>
          rosterParticipantId(left) - rosterParticipantId(right) || left.championId - right.championId),
      }))
      .sort(sortArenaPreviewTeams);
  }

  const groups = new Map<string, MatchRosterTeam>();
  players.forEach((player, index) => {
    const teamIdentifier = rosterTeamIdentifier(player, index);
    const current = groups.get(teamIdentifier) ?? {
      teamIdentifier,
      teamId: player.teamId,
      playerSubteamId: player.playerSubteamId,
      subteamPlacement: rosterSubteamPlacement(player),
      players: [],
    };
    current.players.push(player);
    if (current.subteamPlacement === undefined) current.subteamPlacement = rosterSubteamPlacement(player);
    groups.set(teamIdentifier, current);
  });

  return [...groups.values()]
    .map((team) => ({
      ...team,
      players: [...team.players].sort((left, right) =>
        rosterParticipantId(left) - rosterParticipantId(right) || left.championId - right.championId),
    }))
    .sort(sortArenaPreviewTeams);
}

function rosterPosition(player: MatchRosterPlayer): string | undefined {
  return player.teamPosition;
}

function MatchItemSummarySlot({ slot }: { slot: ItemSlotViewModel }) {
  return <ItemDisplay id={slot.itemId} metadata={slot.item as GameDataMetadata | undefined} className={slot.category === "bootUpgrade" ? "boot-upgrade-item" : undefined}/>;
}

function buildMatchSummaryLoadout(
  match: RecentMatch,
  items: ReadonlyMap<number, GameDataMetadata> | undefined,
  championNames: ReadonlyMap<number, string> | undefined,
) {
  const arenaMatch = isArenaMatch(match);
  const entertainmentMatch = isEntertainmentMatchContext(match);
  const resolvedPosition = resolveMatchDisplayPosition(match, match);
  const buildPosition = resolvedPosition.position === "UNKNOWN" || arenaMatch || entertainmentMatch
    ? undefined
    : resolvedPosition.position;
  return buildMatchBuildViewModel({
    itemSlots: match.itemSlots,
    itemIds: match.itemIds,
    roleBoundItem: match.roleBoundItem,
    items,
    position: buildPosition,
    matchId: match.gameId,
    participant: `${championName(match.championId, championNames)} (${match.championId})`,
    source: "match-summary",
    logUnresolved: true,
  });
}

type MatchSummaryPresentation = {
  build: ReturnType<typeof buildMatchBuildViewModel>;
  arenaMatch: boolean;
  displayAugmentIds: number[];
  hasDisplayAugments: boolean;
  hextechAram: boolean;
  showAugments: boolean;
  entertainmentMatch: boolean;
  showCreepScore: boolean;
  resolvedPosition: ReturnType<typeof resolveMatchDisplayPosition>;
  rolePosition: string;
  laneIcon?: string;
  laneLabel: string;
  modeLabel: string;
  endedAgo: string;
  currentMapName: string;
  allyRoster: MatchRosterPlayer[];
  enemyRoster: MatchRosterPlayer[];
  arenaPreviewTeams: MatchRosterTeam[];
  isArena3x6: boolean;
  hasRoleQuestSlot: boolean;
};

function buildMatchSummaryPresentation(
  match: RecentMatch,
  items: ReadonlyMap<number, GameDataMetadata> | undefined,
  championNames: ReadonlyMap<number, string> | undefined,
): MatchSummaryPresentation {
  const arenaMatch = isArenaMatch(match);
  const displayAugmentIds = positiveAugmentIds(match.augmentIds).slice(0, 6);
  const hasDisplayAugments = displayAugmentIds.length > 0;
  const hextechAram = isHextechAramContext(match, hasDisplayAugments);
  const entertainmentMatch = isEntertainmentMatchContext(match);
  const resolvedPosition = resolveMatchDisplayPosition(match, match);
  const rolePosition = resolvedPosition.position;
  const allyRoster = orderMatchParticipants(
    match.allyRoster?.length ? match.allyRoster : match.allyChampionIds.map((championId) => ({
      championId,
      puuid: "",
      gameName: championName(championId, championNames),
      tagLine: undefined,
      profileIconId: undefined,
    })),
    rosterPosition,
  );
  const enemyRoster = orderMatchParticipants(
    match.enemyRoster?.length ? match.enemyRoster : match.enemyChampionIds.map((championId) => ({
      championId,
      puuid: "",
      gameName: championName(championId, championNames),
      tagLine: undefined,
      profileIconId: undefined,
    })),
    rosterPosition,
  );
  const arenaPreviewTeams = arenaMatch ? arenaPreviewTeamsFor(match, [...allyRoster, ...enemyRoster]) : [];
  return {
    build: buildMatchSummaryLoadout(match, items, championNames),
    arenaMatch,
    displayAugmentIds,
    hasDisplayAugments,
    hextechAram,
    showAugments: hasDisplayAugments && (arenaMatch || hextechAram),
    entertainmentMatch,
    showCreepScore: shouldShowCreepScoreContext(match),
    resolvedPosition,
    rolePosition,
    laneIcon: match.mapId === 11
      && !hextechAram
      && !entertainmentMatch
      && !arenaMatch
      && rolePosition !== "UNKNOWN"
      && resolvedPosition.confidence !== "low"
      ? positionIcon(rolePosition)
      : undefined,
    laneLabel: positionName(rolePosition),
    modeLabel: matchModeDisplayName(match),
    endedAgo: matchEndedAgoLabel(match),
    currentMapName: matchMapDisplayName(match),
    allyRoster,
    enemyRoster,
    arenaPreviewTeams,
    isArena3x6: isArena3x6Context({ ...match, arenaTeams: arenaPreviewTeams }),
    hasRoleQuestSlot: match.mapId === 11 && !entertainmentMatch && !arenaMatch,
  };
}

export type PlayerProfileOpener = (player: MatchRosterPlayer) => void;

export function LiveMatchList({
  matches,
  championNames,
  expanded = false,
  onOpen,
  expandedGameId,
  renderExpanded,
  onOpenPlayer,
  highlightPuuid,
  items,
  perks,
  spells,
  augments,
}: {
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  expanded?: boolean;
  onOpen?: (gameId: string) => void;
  expandedGameId?: string;
  renderExpanded?: (match: RecentMatch) => React.ReactNode;
  onOpenPlayer?: PlayerProfileOpener;
  highlightPuuid?: string;
  items?: ReadonlyMap<number, GameDataMetadata>;
  perks?: ReadonlyMap<number, GameDataMetadata>;
  spells?: ReadonlyMap<number, GameDataMetadata>;
  augments?: ReadonlyMap<number, unknown>;
}) {
  const summaryPresentations = useMemo(
    () => new Map(matches.map((match) => [match.gameId, buildMatchSummaryPresentation(match, items, championNames)])),
    [championNames, items, matches],
  );
  if (!matches.length) {
    return <div className="empty-state">客户端暂未返回历史战绩</div>;
  }

  return <div className={`match-list ${expanded ? "expanded match-cards" : ""}`}>
    {matches.map((match) => {
      const presentation = summaryPresentations.get(match.gameId);
      if (!presentation) return null;
      const {
        build,
        arenaMatch,
        displayAugmentIds,
        hextechAram,
        showAugments,
        entertainmentMatch,
        showCreepScore,
        rolePosition,
        laneIcon,
        laneLabel,
        modeLabel,
        endedAgo,
        currentMapName,
        allyRoster,
        enemyRoster,
        arenaPreviewTeams,
        isArena3x6,
        hasRoleQuestSlot,
      } = presentation;
      const rowExpanded = expandedGameId === match.gameId;
      const isFocusedRosterPlayer = (player: MatchRosterPlayer) => {
        if (player.puuid && highlightPuuid) {
          return player.puuid === highlightPuuid;
        }

        return !player.puuid && player.championId === match.championId;
      };
      const rowClassName = [
        "match-row",
        onOpen ? "interactive" : "",
        rowExpanded ? "selected" : "",
        arenaMatch ? "arena-match-row" : "",
        isArena3x6 ? "arena-3x6-row" : "",
        hextechAram ? "hextech-aram-row" : "",
        entertainmentMatch ? "entertainment-row" : "",
        showCreepScore ? "" : "no-creep-score-row",
      ].filter(Boolean).join(" ");
      return <div className="match-entry" key={match.gameId}><article
      className={rowClassName}
      onClick={() => onOpen?.(match.gameId)}
      aria-expanded={rowExpanded}
    >
      <Badge tone={match.win ? "success" : "danger"} className={`result ${match.win ? "win" : "loss"}`}>
        {match.win ? "胜利" : "失败"}
      </Badge>
      <div className="match-loadout">
        <span className="match-champion-wrap">
          <ChampionAssetImage className="match-champion-icon" id={match.championId} alt={championName(match.championId, championNames)}/>
          {laneIcon && <LazyImage className={`match-position-badge match-position-${rolePosition.toLowerCase()}`} src={laneIcon} title={laneLabel} alt={laneLabel}/>}
        </span>
        <div className="match-loadout-data">
          <div className="match-utilities">
            <div className="spell-stack">
                {match.spellIds.map((id, index) => <SummonerSpellDisplay id={id} metadata={spells?.get(id)} key={`${id}-${index}`}/>)}
            </div>
            {showAugments
              ? <ArenaAugmentStrip augmentIds={displayAugmentIds} augments={augments} size="summary"/>
              : showOrdinaryPerks(match, displayAugmentIds) && <div className="rune-stack">
                <RunePageSummaryPopover perkIds={match.perkIds} primaryStyleId={match.primaryStyleId} subStyleId={match.subStyleId} perks={perks}/>

              </div>}
          </div>
          <MatchEquipmentLine tags={expanded ? match.highlightTags : undefined}>
          <div className="items">
            {build.normalItems.map((slot) => slot.category === "empty"
              ? <i className="match-item-empty" aria-label="空装备槽" key={`empty-${slot.slotIndex}`}/>
              : <MatchItemSummarySlot slot={slot} key={`${slot.slotIndex}-${slot.itemId}`}/>)}
            {build.trinket
              ? <MatchItemSummarySlot slot={build.trinket} key={`trinket-${build.trinket.slotIndex}-${build.trinket.itemId}`}/>
              : <i className="match-item-empty" key="trinket-empty" title="饰品槽为空"/>}
            {hasRoleQuestSlot && build.roleQuestReward
              ? <RoleQuestRewardHover reward={build.roleQuestReward}>
                <LolAssetImage kind="item" id={build.roleQuestReward.itemId}
                  className={`role-quest-item role-quest-reward-icon role-quest-kind-${build.roleQuestReward.kind} ${build.roleQuestReward.kind === "bot" ? "bottom-boot-reward" : ""} ${build.roleQuestReward.kind === "support" ? "support-control-ward" : ""}`}
                  metadataIcon={build.roleQuestReward.iconUrl}
                  alt={build.roleQuestReward.name || `${laneLabel}分路任务`}
                />
              </RoleQuestRewardHover>
              : hasRoleQuestSlot && build.roleBoundItem
              ? <MatchItemSummarySlot slot={build.roleBoundItem} key={`role-bound-${build.roleBoundItem.slotIndex}-${build.roleBoundItem.itemId}`}/>
              : null}
          </div>
          </MatchEquipmentLine>
        </div>
      </div>
      <div className="kda">
        <strong><span>{match.kills}</span> / <em>{match.deaths}</em> / <span>{match.assists}</span></strong>
        <span>{kdaRatio(match)} ({percentText(match.killParticipation)})</span>
      </div>
      {expanded && <div className="match-participation">
        <strong>{percentText(match.damageShare)}</strong>
        <span>{damageNumber(match.damageToChampions)} 伤害</span>
      </div>}
      {expanded && showCreepScore && <div className="match-performance">
        <span><b>{match.creepScore}</b> 补兵</span>
        <span>{(match.creepScore / Math.max(1, match.durationSeconds / 60)).toFixed(1)} / 分钟</span>
      </div>}
      {!expanded && <MatchHighlightTags tags={match.highlightTags}/>}
      <div className="match-meta">
        <b>{modeLabel}</b>
        <span>{durationLabel(match.durationSeconds)}</span>
        <time>{endedAgo}</time>
        <span>{currentMapName}</span>
      </div>
      {expanded && arenaPreviewTeams.length > 0 ? <div
        className={`arena-preview ${isArena3x6 ? "arena-preview--3x6" : ""}`}
        aria-label="斗魂子队预览"
      >
        {arenaPreviewTeams.map((team, teamIndex) => {
          const placement = team.subteamPlacement ?? teamIndex + 1;
          return <div className="arena-preview-team" key={team.teamIdentifier}>
            <span className="arena-preview-place" title={`第 ${placement} 名`}>{placement}</span>
            {team.players.slice(0, 3).map((player, playerIndex) => <button
              type="button"
              className={`arena-preview-icon ${isFocusedRosterPlayer(player) ? "current-player" : ""}`}
              title={player.puuid ? `查看 ${player.gameName}${player.tagLine ? ` #${player.tagLine}` : ""} 的战绩` : player.gameName}
              disabled={!player.puuid || !onOpenPlayer}
              onClick={(event) => {
                event.stopPropagation();
                onOpenPlayer?.(player);
              }}
              key={`${team.teamIdentifier}-${player.puuid || player.championId}-${playerIndex}`}
            ><ChampionAssetImage id={player.championId} alt=""/></button>)}
          </div>;
        })}
      </div> : expanded && <div className="match-rosters" aria-label="双方阵容">
        <div className="ally-roster">
          <strong className="roster-label">我方</strong>
          {allyRoster.map((player, index) => <button
            type="button"
            className={`match-roster-player ${isFocusedRosterPlayer(player) ? "current-player" : ""}`}
            title={player.puuid ? `查看 ${player.gameName}${player.tagLine ? ` #${player.tagLine}` : ""} 的战绩` : player.gameName}
            disabled={!player.puuid || !onOpenPlayer}
            onClick={(event) => {
              event.stopPropagation();
              onOpenPlayer?.(player);
            }}
            key={`ally-${player.puuid || player.championId}-${index}`}
          ><ChampionAssetImage id={player.championId} alt=""/><b>{player.gameName}</b></button>)}
        </div>
        <div className="enemy-roster">
          <strong className="roster-label">对方</strong>
          {enemyRoster.map((player, index) => <button
            type="button"
            className={`match-roster-player ${isFocusedRosterPlayer(player) ? "current-player" : ""}`}
            title={player.puuid ? `查看 ${player.gameName}${player.tagLine ? ` #${player.tagLine}` : ""} 的战绩` : player.gameName}
            disabled={!player.puuid || !onOpenPlayer}
            onClick={(event) => {
              event.stopPropagation();
              onOpenPlayer?.(player);
            }}
            key={`enemy-${player.puuid || player.championId}-${index}`}
          ><ChampionAssetImage id={player.championId} alt=""/><b>{player.gameName}</b></button>)}
        </div>
      </div>}
      {expanded && onOpen && <button
        className="match-detail-button"
        onClick={(event) => {
          event.stopPropagation();
          onOpen(match.gameId);
        }}
        aria-label={rowExpanded ? "收起对局分析" : "展开对局分析"}
        title={rowExpanded ? "收起对局分析" : "展开对局分析"}
      >{rowExpanded ? "⌃" : "⌄"}</button>}
    </article>
      {rowExpanded && renderExpanded?.(match)}
    </div>;
    })}
  </div>;
}

export function MatchListSkeleton({ label = "正在读取历史战绩..." }: { label?: string }) {
  return <div className="match-list match-cards match-skeleton-list" aria-live="polite" aria-busy="true">
    {Array.from({ length: 6 }, (_, index) => <article className="match-row match-skeleton-row" key={index}>
      <Skeleton className="skeleton-pill"/>
      <div className="skeleton-loadout">
        <i/>
        <span><b/><b/></span>
      </div>
      <Skeleton className="skeleton-text"/>
      <Skeleton className="skeleton-text short"/>
      <div className="skeleton-items">{Array.from({ length: 7 }, (_, itemIndex) => <i key={itemIndex}/>)}</div>
    </article>)}
    <span className="match-skeleton-label">{label}</span>
  </div>;
}
