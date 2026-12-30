import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { array, blueSideCamps, firstClearMinute, jungleFrameLimit, killParticipationWeight, number, object, redSideCamps, text, unknownArray } from "./junglePrimitives";
import { detailContext, isExcludedJungleMode, selectJungleParticipant, participantsFor } from "./jungleRoles";
import type { CampStart, JungleGameAnalysis, JungleObjectives, Json, Lane, MapPosition, ObjectiveKey } from "./types";
import { timelineCovers } from "./timelineCoverage";

function timelineFrames(detail: MatchDetail): Json[] {
  return array(object(detail.timeline).frames);
}

function participantFrame(frame: Json | undefined, participantId: number): Json {
  return object(object(frame).participantFrames)[String(participantId)] as Json ?? {};
}

function framePosition(frame: Json): MapPosition | undefined {
  const position = object(frame.position);
  const x = position.x;
  const y = position.y;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || (!x && !y)) return undefined;
  return { x, y };
}

function nearestStartCamp(position: MapPosition): CampStart | undefined {
  const camps = [...blueSideCamps, ...redSideCamps];
  let nearest = camps[0];
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const camp of camps) {
    const dx = position.x - camp.x;
    const dy = position.y - camp.y;
    const distance = dx * dx + dy * dy;
    if (distance < nearestDistance) {
      nearest = camp;
      nearestDistance = distance;
    }
  }
  return nearestDistance <= 2000 ** 2 ? { camp: nearest.camp, side: nearest.side } : undefined;
}

export function zoneFromPosition(position: MapPosition): Lane {
  const { x, y } = position;
  if (x < 5000 && y > 9000) return "top";
  if (x > 9000 && y < 5000) return "bot";
  if (Math.abs(y - x) <= 3500) return "mid";
  return y > x ? "top" : "bot";
}

function gankLaneFromPosition(position: MapPosition): Lane | undefined {
  const { x, y } = position;
  if (x < 5000 && y > 9000) return "top";
  if (x > 9000 && y < 5000) return "bot";
  const diagonalDistance = Math.abs(y - x);
  const averageAxis = (x + y) / 2;
  return diagonalDistance < 4000 && averageAxis > 3000 && averageAxis < 12000 ? "mid" : undefined;
}

function eventPosition(event: Json): MapPosition | undefined {
  return framePosition(event);
}

function eventAssists(event: Json): number[] {
  return unknownArray(event.assistingParticipantIds).map(number).filter(Boolean);
}

function eventTimestamp(event: Json, frame: Json): number {
  return number(event.timestamp) || number(frame.timestamp);
}

function isParticipantInvolved(event: Json, participantId: number): boolean {
  return number(event.killerId) === participantId || eventAssists(event).includes(participantId);
}

function frameCreepScore(frame: Json): number {
  return number(frame.minionsKilled)
    + number(frame.jungleMinionsKilled);
}

function frameLevel(frame: Json): number {
  return number(frame.level) || number(object(frame.championStats).level);
}

function frameChampionDamage(frame: Json): { value: number; available: boolean } {
  const damageStats = object(frame.damageStats);
  const value = [damageStats.totalDamageDoneToChampions, damageStats.totalDamageDealtToChampions,
    frame.totalDamageDoneToChampions, frame.totalDamageDealtToChampions]
    .find((value): value is number => typeof value === "number" && Number.isFinite(value));
  return { value: value ?? 0, available: value !== undefined };
}

function emptyObjectives(): JungleObjectives {
  return {
    dragons: 0,
    voidgrubs: 0,
    heralds: 0,
    barons: 0,
    soloDragons: 0,
    soloDragonSamples: 0,
    firstTimes: {},
  };
}

function objectiveKeyFromMonsterType(monsterType: string): ObjectiveKey | undefined {
  const normalized = monsterType.toUpperCase().replace(/[\s-]+/g, "_");
  if (normalized === "DRAGON") return "dragon";
  if (["HORDE", "VOIDGRUB", "VOID_GRUB", "VOIDGRUBS", "VOID_GRUBS"].includes(normalized)) return "voidgrubs";
  if (["RIFTHERALD", "RIFT_HERALD", "HERALD"].includes(normalized)) return "herald";
  if (["BARON_NASHOR", "BARON"].includes(normalized)) return "baron";
  return undefined;
}

export function analyzeJungleGame(
  detail: MatchDetail,
  match: RecentMatch | undefined,
  puuid?: string,
): JungleGameAnalysis | undefined {
  const context = detailContext(detail, match);
  if (context.mapId !== 11 || isExcludedJungleMode(context.gameMode, context.gameType)) return undefined;

  const participant = selectJungleParticipant(detail, context, puuid);
  if (!participant) return undefined;
  const participantId = number(participant.participantId);
  const teamId = number(participant.teamId);
  if (!participantId || !teamId) return undefined;

  const frames = timelineFrames(detail);
  if (!frames.length) return undefined;

  const analysis: JungleGameAnalysis = {
    gameId: detail.gameId || match?.gameId || "",
    championId: number(participant.championId) || match?.championId || 0,
    teamId,
    topZoneWeightSum: 0,
    midZoneWeightSum: 0,
    botZoneWeightSum: 0,
    totalZoneWeightSum: 0,
    topGanks: 0,
    midGanks: 0,
    botGanks: 0,
    level3Gank: false,
    level4Gank: false,
    level3GankPositions: [],
    level4GankPositions: [],
    objectives: emptyObjectives(),
    minutePositions: [],
    gankPositions: [],
  };

  const frameAtMinute = (minute: number) => frames.find((frame) => Math.abs(number(frame.timestamp) - minute * 60_000) <= 15_000);
  const startFrame = participantFrame(frameAtMinute(firstClearMinute), participantId);
  const startPosition = framePosition(startFrame);
  if (startPosition) analysis.startCamp = nearestStartCamp(startPosition);
  analysis.objectives.complete = timelineCovers(frames, number(detail.game.gameDuration) * 1000);

  const addZoneWeight = (position: MapPosition, weight: number) => {
    const lane = zoneFromPosition(position);
    if (lane === "top") analysis.topZoneWeightSum += weight;
    if (lane === "mid") analysis.midZoneWeightSum += weight;
    if (lane === "bot") analysis.botZoneWeightSum += weight;
    analysis.totalZoneWeightSum += weight;
    return lane;
  };

  for (let minute = 1; minute <= jungleFrameLimit; minute += 1) {
    const currentFrame = participantFrame(frameAtMinute(minute), participantId);
    const position = framePosition(currentFrame);
    if (!position) continue;
    const lane = addZoneWeight(position, 1);
    analysis.minutePositions.push({ ...position, lane });
  }

  let firstDragonTeamId: number | undefined;
  for (const frame of frames) {
    for (const event of array(frame.events)) {
      const timestamp = eventTimestamp(event, frame);
      const type = text(event.type);
      if (type === "CHAMPION_KILL" && timestamp <= jungleFrameLimit * 60_000 && isParticipantInvolved(event, participantId)) {
        const position = eventPosition(event);
        if (!position) continue;
        addZoneWeight(position, killParticipationWeight);
        const gankLane = gankLaneFromPosition(position);
        if (gankLane) {
          if (gankLane === "top") analysis.topGanks += 1;
          if (gankLane === "mid") analysis.midGanks += 1;
          if (gankLane === "bot") analysis.botGanks += 1;
          analysis.gankPositions.push({ ...position, lane: gankLane });
        }
      }

      if (type === "CHAMPION_KILL" && timestamp <= 240_000 && isParticipantInvolved(event, participantId)) {
        const position = eventPosition(event);
        if (!position) continue;
        const lane = gankLaneFromPosition(position) ?? zoneFromPosition(position);
        const item = { ...position, lane };
        if (timestamp <= 180_000) analysis.level3GankPositions.push(item);
        else analysis.level4GankPositions.push(item);
      }

      if (type !== "ELITE_MONSTER_KILL") continue;
      const objectiveKey = objectiveKeyFromMonsterType(text(event.monsterType) || text(event.monsterSubType));
      if (!objectiveKey) continue;
      const killerId = number(event.killerId);
      const killer = participantsFor(detail).find((player) => number(player.participantId) === killerId);
      const killerTeamId = number(event.killerTeamId) || number(event.teamId) || number(killer?.teamId);
      if (![100, 200].includes(killerTeamId) || timestamp <= 0) continue;
      const isOwnTeam = killerTeamId === teamId;
      const timestampSeconds = Math.floor(timestamp / 1000);
      if (objectiveKey === "dragon") {
        if (!firstDragonTeamId) {
          firstDragonTeamId = killerTeamId;
          analysis.objectives.gotFirstDragon = killerTeamId === teamId;
        }
        if (!isOwnTeam) continue;
        analysis.objectives.firstTimes.dragon ??= timestampSeconds;
        analysis.objectives.dragons += 1;
        const knownAssists = Array.isArray(event.assistingParticipantIds) && event.assistingParticipantIds.every(id => Number.isInteger(id) && id > 0);
        if (killerId !== participantId || knownAssists) analysis.objectives.soloDragonSamples! += 1;
        if (killerId === participantId && knownAssists && eventAssists(event).length === 0) {
          analysis.objectives.soloDragons += 1;
        }
      } else if (objectiveKey === "voidgrubs") {
        if (!isOwnTeam) continue;
        analysis.objectives.firstTimes.voidgrubs ??= timestampSeconds;
        analysis.objectives.voidgrubs += 1;
      } else if (objectiveKey === "herald") {
        if (!isOwnTeam) continue;
        analysis.objectives.firstTimes.herald ??= timestampSeconds;
        analysis.objectives.heralds += 1;
      } else if (objectiveKey === "baron") {
        if (!isOwnTeam) continue;
        analysis.objectives.firstTimes.baron ??= timestampSeconds;
        analysis.objectives.barons += 1;
      }
    }
  }

  const frame3 = participantFrame(frameAtMinute(3), participantId);
  const frame4 = participantFrame(frameAtMinute(4), participantId);
  const damage3 = frameChampionDamage(frame3);
  const damage4 = frameChampionDamage(frame4);
  analysis.earlyGankKnown = Boolean(frameLevel(frame3) && ("minionsKilled" in frame3 || "jungleMinionsKilled" in frame3)
    && damage3.available && damage4.available);
  const level3CreepScore = frameCreepScore(frame3);
  analysis.level3Gank = level3CreepScore >= 12
    && level3CreepScore < 20
    && frameLevel(frame3) === 3
    && (damage3.available ? damage3.value > 0 : analysis.level3GankPositions.length > 0);
  analysis.level4Gank = damage4.available
    ? damage4.value > damage3.value || analysis.level4GankPositions.length > 0
    : analysis.level4GankPositions.length > 0;

  return analysis.totalZoneWeightSum > 0 ? analysis : undefined;
}
