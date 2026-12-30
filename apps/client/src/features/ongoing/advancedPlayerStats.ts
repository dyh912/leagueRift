import type { MatchDetail } from "@leaguerift/game-bridge";
import { participantPuuid, rawParticipantPosition, normalizePosition, hasSmite } from "../matches/jungleRoleResolver";
import { isExcludedJungleMode } from "../matches/jungle/analysis/jungleRoles";
import { timelineCovers } from "../matches/jungle/analysis/timelineCoverage";
type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === "object" ? value as Json : {};
const array = (value: unknown): Json[] => Array.isArray(value) ? value.map(object) : [];
const finite = (value: unknown): number | undefined => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const knownAssists = (value: unknown): value is number[] => Array.isArray(value) && value.every(id => Number.isInteger(id) && id > 0);
export type AdvancedPlayerStats = {
  avgSoloKills?: number;
  avgDamageTakenPercentageOfTeam?: number;
  avgEarlyDeathsWithEnemyJunglerInvolved?: number;
  earlyDeathsWithEnemyJunglerInvolvedGamesCount: number;
  coverage: { damageTaken: number; soloKills: number; earlyJungleDeaths: number };
};

/** 未知字段保持缺省；仅在观测到完整真实时间线后才记为 0。 */
export function analyzeAdvancedPlayerStats(details: MatchDetail[], puuid: string): AdvancedPlayerStats {
  const seen = new Set<string>();
  let damageTaken = 0, teamDamageTaken = 0, damageGames = 0;
  const solos: number[] = [], earlyDeaths: number[] = [];
  for (const detail of details) {
    if (seen.has(detail.gameId)) continue;
    seen.add(detail.gameId);
    const game = object(detail.game);
    const identities = new Map(array(game.participantIdentities).map((i) => [i.participantId, object(i.player)]));
    const players: Array<Json & { identity: Json; stats: Json }> = array(game.participants).map((p) => ({ ...p, identity: identities.get(p.participantId) ?? object(p.identity), stats: object(p.stats) }));
    const player = players.find((p) => participantPuuid(p).toLowerCase() === puuid.toLowerCase());
    if (!player || ![100,200].includes(Number(player.teamId)) || !Number.isInteger(player.participantId) || Number(player.participantId) <= 0) continue;
    const teammates = players.filter((p) => p.teamId === player.teamId);
    const taken = teammates.map((p) => finite(p.stats.totalDamageTaken));
    const ownTaken = finite(player.stats.totalDamageTaken);
    if (ownTaken !== undefined && teammates.length >= 5 && taken.every((n) => n !== undefined)) {
      const total = taken.reduce<number>((sum, n) => sum + n!, 0);
      if (total > 0) { damageTaken += ownTaken; teamDamageTaken += total; damageGames += 1; }
    }
    const frames = array(object(detail.timeline).frames);
    const duration = finite(game.gameDuration);
    const lastTimestamp = Math.max(0, ...frames.map((f) => finite(f.timestamp) ?? 0));
    if (!frames.length || frames.some((f) => !Array.isArray(f.events)) || !duration) continue;
    const events = frames.flatMap((f) => array(f.events)).filter((e) => e.type === "CHAMPION_KILL");
    // 仅凭较晚的终帧不足以证明时间线覆盖了前期对局。
    const covers = (until: number) => timelineCovers(frames, until);
    if (covers(duration * 1_000) && events.filter((e) => e.killerId === player.participantId).every((e) => knownAssists(e.assistingParticipantIds))) {
      // 缺少助攻列表表示未知，不能作为单杀依据。
      solos.push(events.filter((e) => e.killerId === player.participantId && Array.isArray(e.assistingParticipantIds) && e.assistingParticipantIds.length === 0).length);
    }
    if (Number(game.mapId) !== 11 || (game.gameMode && game.gameMode !== "CLASSIC")
      || isExcludedJungleMode(String(game.gameMode ?? ""), String(game.gameType ?? ""))
      || !covers(Math.min(900, duration) * 1_000) || lastTimestamp + 60_000 < Math.min(900, duration) * 1_000) continue;
    const enemies = players.filter((p) => p.teamId !== player.teamId);
    const explicit = enemies.filter((p) => normalizePosition(rawParticipantPosition(p)) === "JUNGLE");
    const smite = enemies.filter((p) => ["UNKNOWN", ""].includes(normalizePosition(rawParticipantPosition(p))) && hasSmite(p));
    const enemyJungler = explicit.length === 1 ? explicit[0] : explicit.length === 0 && smite.length === 1 ? smite[0] : undefined;
    if (!enemyJungler || !Number.isInteger(enemyJungler.participantId) || Number(enemyJungler.participantId) <= 0) continue;
    if (events.some((e) => e.victimId === player.participantId && (finite(e.timestamp) === undefined
      || Number(e.timestamp) < 0 || (Number(e.timestamp) < 900_000 && e.killerId !== enemyJungler.participantId && !knownAssists(e.assistingParticipantIds))))) continue;
    earlyDeaths.push(events.filter((e) => e.victimId === player.participantId && typeof e.timestamp === "number" && e.timestamp < 900_000
      && (e.killerId === enemyJungler.participantId || (Array.isArray(e.assistingParticipantIds) && e.assistingParticipantIds.includes(enemyJungler.participantId)))).length);
  }
  const average = (values: number[]) => values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : undefined;
  return {
    avgSoloKills: average(solos),
    avgDamageTakenPercentageOfTeam: damageGames ? damageTaken / teamDamageTaken : undefined,
    avgEarlyDeathsWithEnemyJunglerInvolved: average(earlyDeaths),
    earlyDeathsWithEnemyJunglerInvolvedGamesCount: earlyDeaths.length,
    coverage: { damageTaken: damageGames, soloKills: solos.length, earlyJungleDeaths: earlyDeaths.length },
  };
}
