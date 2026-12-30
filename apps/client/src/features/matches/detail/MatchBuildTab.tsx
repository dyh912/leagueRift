import { skillLevelUps } from "./skillLevelUps";
import { SkillUpgradeSequence } from "./SkillUpgradeSequence";
import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import type { MatchDetail } from "@leaguerift/game-bridge";
import { matchGoldK } from "../../../game-data";
import { isArenaMatch } from "../arena/resolveArenaAugments";
import { normalizeClassicBuild } from "../classic/model/normalizeClassicBuild";
import { normalizeClassicParticipant } from "../classic/model/normalizeClassicParticipant";
import { buildMatchBuildViewModel } from "../roleQuestReward";
import { isSummonersRiftPositionContext, resolveMatchDisplayPosition } from "../../../shared/match/position/MatchPositionResolver";
import { BuildItemSlots, ItemIcon, detailMatchPositionContext, number, object, participantItemSlots, participantRoleBoundItem, playerName, text, timeLabel, timelineEvents, timelineFrames, type DetailPlayer, type Json } from "./MatchDetailShared";

export function BuildView({ detail, participants, items }: { detail: MatchDetail; participants: DetailPlayer[]; items: ReadonlyMap<number, Json> }) {
  const events = timelineEvents(detail);
  const frames = timelineFrames(detail);
  const itemMetadata = items;
  const gameInfo = object(detail.game);
  const matchContext = detailMatchPositionContext(detail);
  const showRoleQuestRewards = isSummonersRiftPositionContext(matchContext) && !isArenaMatch(matchContext);
  const gameVersion = text(gameInfo.gameVersion) || text(gameInfo.gameVersionString);
  return <div className="build-grid">{participants.map((player) => {
    const normalizedPlayer = normalizeClassicParticipant(player);
    const id = normalizedPlayer.participantId;
    const resolvedPosition = resolveMatchDisplayPosition(player, matchContext).position;
    const playerPosition = showRoleQuestRewards && resolvedPosition !== "UNKNOWN" ? resolvedPosition : undefined;
    const playerEvents = events.filter((event) => number(event.participantId) === id);
    const skills = skillLevelUps(events, id);
    const purchases = playerEvents.filter((event) => text(event.type) === "ITEM_PURCHASED" && number(event.itemId) > 0)
      .sort((a, b) => number(a.timestamp) - number(b.timestamp));
    const itemGroups = normalizeClassicBuild(purchases);
    const finalBuild = buildMatchBuildViewModel({
      itemSlots: participantItemSlots(normalizedPlayer.stats),
      roleBoundItem: participantRoleBoundItem(player),
      items: itemMetadata,
      position: playerPosition,
      matchId: detail.gameId,
      gameVersion,
      participant: playerName(player),
      source: "match-build",
      logUnresolved: true,
    });
    let previousLevel = 0;
    const milestones = frames.flatMap((frame) => {
      const participantFrame = object(object(frame.participantFrames)[String(id)]);
      const level = number(participantFrame.level);
      if (!level || level === previousLevel) return [];
      previousLevel = level;
      return [{
        level,
        timestamp: number(frame.timestamp),
        gold: number(participantFrame.totalGold),
        cs: number(participantFrame.minionsKilled) + number(participantFrame.jungleMinionsKilled),
      }];
    });
    return <article className="build-card" key={id}>
        <header><ChampionAssetImage id={normalizedPlayer.championId} alt=""/><strong>{normalizedPlayer.riotId || playerName(player)}</strong></header>
      <div className="build-sections">
        <section className="build-section">
          <span className="build-label">技能构建</span>
          {skills.length ? <SkillUpgradeSequence upgrades={skills}/>
            : <p className="data-unavailable">该场时间线未提供技能槽事件，以下展示可验证的等级成长节点。</p>}
          {!skills.length && milestones.length > 0 && <div className="level-milestones">{milestones.map((milestone) => <span key={`${milestone.level}-${milestone.timestamp}`}><b>{milestone.level}</b><small>{timeLabel(milestone.timestamp)}</small><em>{matchGoldK(milestone.gold)} 金币 · {milestone.cs} 补刀</em></span>)}</div>}
        </section>
        <section className="build-section">
          <span className="build-label">{purchases.length ? "装备购买" : "最终装备"}</span>
          {purchases.length ? <div className="match-build-purchases">{itemGroups.map((group, groupIndex) => <span className="match-build-purchase-step" key={`purchase-batch-${groupIndex}`}>
            {groupIndex > 0 && <span className="match-build-purchase-arrow" aria-hidden="true">→</span>}
            <span className="match-build-purchase-group">{group.events.map((event, index) => <span className="match-build-purchase-item" key={`${number(event.timestamp)}-${number(event.itemId)}-${index}`}>
              <ItemIcon itemId={number(event.itemId)} items={itemMetadata}/>
              <small>{timeLabel(event.timestamp)}</small>
            </span>)}</span>
          </span>)}</div>
            : <><div className="item-sequence final-build"><BuildItemSlots build={finalBuild} items={itemMetadata} showRoleQuest={showRoleQuestRewards}/></div><p className="data-unavailable">该场时间线未提供装备购买事件，因此不推测购买顺序。</p></>}
        </section>
      </div>
    </article>;
  })}</div>;
}
