import type { CurrentGameSnapshot, CurrentGameTeam } from "@leaguerift/game-bridge";
import { normalizePosition } from "./resolveCurrentPosition";

const riftQueues = new Set([400, 420, 430, 440, 490, 700, 720]);

/** 仅依据当前阵容信息判断；展示顺序与历史分路不代表本局位置。 */
export function currentJungler(snapshot: CurrentGameSnapshot, team: CurrentGameTeam) {
  const mode = snapshot.gameMode?.toUpperCase();
  if (mode && mode !== "CLASSIC") return undefined;
  if (snapshot.mapId != null && snapshot.mapId !== 11) return undefined;
  if (snapshot.queueId != null && snapshot.queueId !== 0 && !riftQueues.has(snapshot.queueId)) return undefined;
  if (snapshot.mapId !== 11 && !(snapshot.phase === "champ-select"
    && (riftQueues.has(snapshot.queueId ?? -1) || mode === "CLASSIC"))) return undefined;
  const roster = team.players.filter((player) => player.puuid?.trim() && !player.puuid.trim().toLowerCase().startsWith("unknown-"));
  const explicit = roster.filter((player) => normalizePosition(player.position) === "JUNGLE");
  if (explicit.length === 1) return explicit[0];
  if (explicit.length > 1) return undefined;
  const smite = roster.filter((player) => normalizePosition(player.position) === "UNKNOWN" && player.spellIds.includes(11));
  return smite.length === 1 ? smite[0] : undefined;
}
