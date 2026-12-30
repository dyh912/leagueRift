import { DamageMetric } from "./DamageMetric";
import { SummonerSpellDisplay } from "../../game-data/display/SummonerSpellDisplay";
import { RunePageSummaryPopover } from "../../game-data/display/RunePageSummaryPopover";
import { showOrdinaryPerks } from "../../game-data/display/gameDataModeRules";
import { normalizeClassicRunes } from "../classic/model/normalizeClassicRunes";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import type { GameDataMetadata, MatchCoreDetail, MatchDetail, MatchRosterPlayer, PerkMetadata } from "@leaguerift/game-bridge";
import { championName, matchGoldK, positionIcon } from "../../../game-data";
import { ArenaAugmentStrip } from "../arena/ArenaAugmentStrip";
import { isSummonersRiftPositionContext, resolveMatchPosition } from "../../../shared/match/position/MatchPositionResolver";
import { readArenaAugmentIds } from "../arena/resolveArenaAugments";
import { JunglePathingTrigger } from "../JunglePathingCard";
import { participantPuuid as resolvedParticipantPuuid, resolveParticipantRoles } from "../jungleRoleResolver";
import { shouldShowCreepScoreContext } from "../matchDisplayRules";
import { orderMatchParticipants } from "../MatchParticipantOrdering";
import { normalizeClassicParticipant } from "../classic/model/normalizeClassicParticipant";
import { normalizeClassicTeam } from "../classic/model/normalizeClassicTeam";
import { buildMatchBuildViewModel } from "../roleQuestReward";
import { BuildItemSlots, HoverCard, ObjectiveIcon, PlayerRadar, array, detailMatchPositionContext, mergeDetailContext, number, object, overviewColumnsFor, overviewGridTemplate, overviewMinimumWidth, overviewModeFor, overviewPositionText, participantItemSlots, participantRoleBoundItem, participantSpells, participantsFor, playerName, playerRiotId, rosterPlayerFromDetailParticipant, teamObjective, teamRecord, text, type DetailPlayer, type DetailTeamGroup, type Json, type JungleRequestHandler, type JungleSampleResolver } from "./MatchDetailShared";

export function TeamTable({
  detail,
  teamGroup,
  championNames,
  items,
  augments,
  spells,
  perks,
  jungleSamplesFor,
  onRequestJungleDetails,
  onRequestCurrentTimeline,
  currentTimelineLoading,
  currentTimelineError,
  onOpenPlayer,
  presentation,
}: {
  detail: MatchCoreDetail | MatchDetail;
  teamGroup: DetailTeamGroup;
  championNames?: ReadonlyMap<number, string>;
  items: ReadonlyMap<number, Json>;
  augments: ReadonlyMap<number, unknown>;
  spells: ReadonlyMap<number, GameDataMetadata>;
  perks: ReadonlyMap<number, PerkMetadata>;
  jungleSamplesFor: JungleSampleResolver;
  onRequestJungleDetails?: JungleRequestHandler;
  onRequestCurrentTimeline?: () => void;
  currentTimelineLoading?: boolean;
  currentTimelineError?: string;
  onOpenPlayer?: (player: MatchRosterPlayer) => void;
  presentation?: "ongoing";
}) {
  const gameInfo = object(detail.game);
  const allParticipants = participantsFor(detail);
  const matchContext = detailMatchPositionContext(detail);
  const teamBase = teamGroup.participants;
  const normalizedTeam = !teamGroup.isCherrySubteam && teamGroup.teamId !== undefined
    ? normalizeClassicTeam(teamBase, teamGroup.teamId).participants.map((participant) => participant.raw as DetailPlayer)
    : teamBase;
  const resolvedRoles = resolveParticipantRoles(teamBase, matchContext);
  const team = orderMatchParticipants(normalizedTeam, (participant) =>
    resolvedRoles.get(number(participant.participantId))
      ?? resolveMatchPosition(participant, teamBase, matchContext).position);
  const teamHasAugments = allParticipants.some((player) => readArenaAugmentIds(player).length > 0);
  const overviewMode = overviewModeFor(matchContext, teamHasAugments);
  const showCreepScore = shouldShowCreepScoreContext(matchContext);
  const overviewColumns = overviewColumnsFor(overviewMode, showCreepScore, allParticipants.some((player) => participantRoleBoundItem(player) > 0));
  const arenaMatch = overviewMode === "CHERRY";
  const showSummonersRiftRole = isSummonersRiftPositionContext(matchContext) && !arenaMatch;
  const overviewPlayerGrid = overviewGridTemplate(overviewColumns);
  const ongoingClassic = presentation === "ongoing" && overviewMode === "DEFAULT";
  const playerGrid = ongoingClassic
    ? ["minmax(240px,1fr)", ...overviewColumns.map((column) => ({ kda: "125px", damage: "150px", cs: "100px", gold: "95px", items: "220px", augments: column.width })[column.name])].join(" ")
    : overviewPlayerGrid;
  const showRoleBoundColumn = showSummonersRiftRole && allParticipants.some((player) => participantRoleBoundItem(player) > 0);
  const showRunes = showOrdinaryPerks(matchContext, team.flatMap(readArenaAugmentIds));
  const gameVersion = text(gameInfo.gameVersion) || text(gameInfo.gameVersionString);
  const won = teamGroup.isCherrySubteam ? teamGroup.subteamPlacement === 1 : Boolean(team[0]?.stats.win);
  const teamInfo = teamGroup.teamId !== undefined && !teamGroup.isCherrySubteam ? teamRecord(detail, teamGroup.teamId) : {};
  const bans = array(teamInfo.bans).map((ban) => number(ban.championId)).filter(Boolean);
  const teamKills = team.reduce((sum, player) => sum + number(player.stats.kills), 0);
  const teamDeaths = team.reduce((sum, player) => sum + number(player.stats.deaths), 0);
  const teamAssists = team.reduce((sum, player) => sum + number(player.stats.assists), 0);
  const teamGold = team.reduce((sum, player) => sum + number(player.stats.goldEarned), 0);
  const objectives = [
    ["tower", "防御塔", teamObjective(teamInfo, "tower", "towerKills")],
    ["dragon", "元素亚龙", teamObjective(teamInfo, "dragon", "dragonKills")],
    ["baron", "纳什男爵", teamObjective(teamInfo, "baron", "baronKills")],
    ["inhibitor", "召唤水晶", teamObjective(teamInfo, "inhibitor", "inhibitorKills")],
    ["herald", "峡谷先锋", teamObjective(teamInfo, "riftHerald", "riftHeraldKills")],
  ] as const;
  const showAugments = overviewColumns.some((column) => column.name === "augments");
  const augmentSlotCount = team.some((player) => (readArenaAugmentIds(player)[5] ?? 0) > 0) ? 6 : 5;
  const matchMaximumDamage = Math.max(1, ...allParticipants.map((player) => number(player.stats.totalDamageDealtToChampions)));
  const matchMaximumTaken = Math.max(1, ...allParticipants.map((player) => number(player.stats.totalDamageTaken)));
  return <section className={`detail-team ${won ? "won" : "lost"} ${showAugments ? "has-augments" : ""} ${teamGroup.isCherrySubteam ? "detail-team-cherry" : ""}`}>
    <header className="detail-team-head">
      <div className="detail-team-result">
        <strong>{teamGroup.isCherrySubteam ? teamGroup.label : `${won ? "胜利" : "失败"} · ${teamGroup.label}`}</strong>
        <span>{teamKills} / {teamDeaths} / {teamAssists}</span>
        <b>{matchGoldK(teamGold)}</b>
      </div>
      {!teamGroup.isCherrySubteam && <div className="detail-objectives" aria-label="团队战略点">
        {objectives.map(([type, label, value]) => <span title={label} key={type}>
          <ObjectiveIcon type={type}/><b>{value}</b>
        </span>)}
      </div>}
      {!teamGroup.isCherrySubteam && <div className="detail-bans"><span>禁用</span>{bans.length
        ? bans.map((championId, index) => <ChampionAssetImage id={championId} title={championName(championId, championNames)} alt="" key={`${championId}-${index}`}/>)
        : <em>无 BP 数据</em>}</div>
      }
    </header>
    {team.map((player) => {
      const normalizedPlayer = normalizeClassicParticipant(player);
      const normalizedRunes = normalizeClassicRunes(player, perks);
      const runePerkIds = [
        ...normalizedRunes.selected.map(({ id }) => id),
        normalizedRunes.statShards.offense,
        normalizedRunes.statShards.flex,
        normalizedRunes.statShards.defense,
      ].filter((id) => id > 0);
      const championId = normalizedPlayer.championId;
      const stats = normalizedPlayer.stats;
      const cs = number(stats.totalMinionsKilled) + number(stats.neutralMinionsKilled);
      const resolved = resolveMatchPosition(player, team, matchContext);
      const rawResolvedPosition = resolved.position;
      // 让总览分路标签与打野分析入口共用完全相同的队伍级分路解析器，
      // 以防止历史载荷中多名玩家带有陈旧分路字段时
      // 出现重复打野的误判。
      const resolvedPosition = showSummonersRiftRole
        ? resolvedRoles.get(number(player.participantId)) ?? rawResolvedPosition
        : rawResolvedPosition;
      const hasResolvedPosition = resolvedPosition !== "UNKNOWN";
      const isJungle = showSummonersRiftRole && resolvedPosition === "JUNGLE";
      const showPositionIcon = showSummonersRiftRole
        && hasResolvedPosition;
      const role = overviewPositionText(resolvedPosition, matchContext, overviewMode);
      const laneIcon = showPositionIcon ? positionIcon(resolvedPosition) : undefined;
      const playerPuuid = resolvedParticipantPuuid(player);
      const riotId = playerRiotId(player);
      const rosterPlayer = rosterPlayerFromDetailParticipant(player, detail.platformId);
      const build = buildMatchBuildViewModel({
        itemSlots: participantItemSlots(stats),
        roleBoundItem: participantRoleBoundItem(player),
        items,
        position: showPositionIcon ? resolvedPosition : undefined,
        matchId: detail.gameId,
        gameVersion,
        participant: riotId,
        source: "match-detail",
        logUnresolved: true,
      });
      const jungleSamples = jungleSamplesFor(playerPuuid);
      const playerJungleDetails = "timeline" in detail
        ? mergeDetailContext(detail, jungleSamples.details)
        : jungleSamples.details;
      const playerAugments = showAugments ? readArenaAugmentIds(player) : [];
      return <div
        className={`detail-player detail-player-mode-${overviewMode.toLowerCase()}`}
        style={{
          gridTemplateColumns: playerGrid,
          minWidth: ongoingClassic ? showCreepScore ? "950px" : "850px" : overviewMinimumWidth(overviewMode, showCreepScore),
        }}
        key={`${teamGroup.teamIdentifier}-${number(player.participantId) || championId}`}
      >
        <div className="detail-player-info">
          <HoverCard label={`查看${playerName(player)}六维表现`} content={<PlayerRadar player={player} team={team}/>}>
            <span className="detail-player-avatar-wrap">
              <ChampionAssetImage className="detail-player-avatar" id={championId} alt=""/>
              {presentation === "ongoing"
                ? number(stats.champLevel) > 0 && <small className="ongoing-match-detail-level">{number(stats.champLevel)}</small>
                : laneIcon && <img className={`detail-position-badge match-position-${resolvedPosition.toLowerCase()}`} src={laneIcon} title={role} alt={role}/>}
            </span>
          </HoverCard>
          <div className="detail-utilities">
            <div>{participantSpells(player).map((id, index) => <SummonerSpellDisplay id={id} metadata={spells.get(id)} key={`${id}-${index}`}/>)}</div>
            {showRunes && <div className="detail-rune-stack"><RunePageSummaryPopover
              perkIds={runePerkIds}
              primaryStyleId={normalizedRunes.primaryStyleId}
              subStyleId={normalizedRunes.subStyleId}
              perks={perks}
            /></div>}

          </div>
          <div className="detail-player-name">
            {rosterPlayer && onOpenPlayer
              ? <button className="detail-player-name-button" type="button" title={`查看 ${riotId} 的战绩`} onClick={() => onOpenPlayer(rosterPlayer)}>{riotId}</button>
              : <strong title={riotId}>{riotId}</strong>}
            <span className="participant-position-line">
              {presentation === "ongoing" && laneIcon && <img className="ongoing-match-detail-role" src={laneIcon} title={role} alt={role}/>}
              <em>{role}</em>
              {isJungle && <JunglePathingTrigger championTabsMode="current"
                matches={jungleSamples.matches}
                details={playerJungleDetails}
                puuid={playerPuuid}
                championId={championId}
                championNames={championNames}
                playerName={riotId}
                teamId={teamGroup.teamId === 100 ? 100 : 200}
                gameId={detail.gameId}
                triggerMode="text"
                triggerText="打野偏好"
                showCopyAll={false}
                loading={jungleSamples.loading || currentTimelineLoading}
                error={jungleSamples.error ?? currentTimelineError}
                diagnostics={jungleSamples.diagnostics}
                onRetry={() => onRequestJungleDetails?.({ puuid: playerPuuid, championId, platformId: detail.platformId, scope: "live", retry: true })}
                onOpen={() => {
                  onRequestCurrentTimeline?.();
                  onRequestJungleDetails?.({ puuid: playerPuuid, championId, platformId: detail.platformId, scope: "live" });
                }}

              />}
            </span>
          </div>
        </div>
        {overviewColumns.map((column) => {
          if (column.name === "augments") {
            return <div className="detail-overview-cell detail-augments-cell augments-cell" key={column.name}>
              <ArenaAugmentStrip
                augmentIds={playerAugments}
                augments={augments}
                size="detail"
                slots={augmentSlotCount}
                className="detail-augments"
              />
            </div>;
          }
          if (column.name === "kda") {
            return <div className="detail-overview-cell detail-kda kda-cell" key={column.name}>
              <strong>{number(stats.kills)}/{number(stats.deaths)}/{number(stats.assists)} ({((teamKills > 0 ? (number(stats.kills) + number(stats.assists)) / teamKills : 0) * 100).toFixed(0)}%)</strong>
              <span>{((number(stats.kills) + number(stats.assists)) / Math.max(1, number(stats.deaths))).toFixed(2)} KDA</span>
            </div>;
          }
          if (column.name === "damage") {
            return <div className="detail-overview-cell detail-damage-cell damage-cell" key={column.name}>
              <div className="detail-damage">
                <DamageMetric stats={stats} maximum={matchMaximumDamage} type="dealt"/>
                <DamageMetric stats={stats} maximum={matchMaximumTaken} type="taken"/>
              </div>
            </div>;
          }
          if (column.name === "cs") {
            return <div className="detail-overview-cell detail-cs cs-cell" key={column.name}>
              <strong>{cs} 补刀</strong>
              <span>{(cs / Math.max(1, number(object(detail.game).gameDuration) / 60)).toFixed(1)} / 分钟</span>
            </div>;
          }
          if (column.name === "gold") {
            return <div className="detail-overview-cell detail-gold gold-cell" key={column.name}>
              <strong>{matchGoldK(number(stats.goldEarned))}</strong>
              <span>{(number(stats.goldEarned) / Math.max(1, number(gameInfo.gameDuration) / 60)).toFixed(1)} / 分钟</span>
            </div>;
          }
          return <div className="detail-overview-cell detail-items-cell items-cell" key={column.name}>
            <div className="detail-items"><BuildItemSlots
              build={build}
              items={items}
              showRoleQuest={showSummonersRiftRole || participantRoleBoundItem(player) > 0}
              reserveRoleQuest={showRoleBoundColumn}
            /></div>
          </div>;
        })}
      </div>;
    })}
  </section>;
}
