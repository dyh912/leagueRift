type Json = Record<string, unknown>;
function object(value: unknown): Json { return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {}; }
function first(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === "string" && Boolean(value.trim()))?.trim();
}

/** 同时修复旧版缓存的 SGP 核心数据，绝不将冲突 PUUID 的昵称绑定到当前玩家。 */
export function normalizeMatchParticipantIdentity(participant: Json, supplied?: Json): Json {
  const direct = object(participant.identity);
  const puuid = first(participant.puuid, direct.puuid, supplied?.puuid);
  const safe = (identity: Json) => !puuid || !first(identity.puuid) || first(identity.puuid) === puuid ? identity : {};
  const identity = { ...safe(direct), ...safe(supplied ?? {}) };
  const gameName = first(participant.riotIdGameName, identity.riotIdGameName, identity.gameName, participant.gameName,
    identity.summonerName, participant.summonerName);
  const tagLine = first(participant.riotIdTagline, participant.riotIdTagLine, identity.riotIdTagline, identity.riotIdTagLine,
    identity.tagLine, participant.tagLine, identity.gameTag, participant.gameTag);
  return { ...identity, ...(puuid ? { puuid } : {}), ...(gameName ? { gameName } : {}), ...(tagLine ? { tagLine } : {}) };
}
