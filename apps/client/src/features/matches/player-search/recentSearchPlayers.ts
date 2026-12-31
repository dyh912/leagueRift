import type { QuickSummoner } from "../history-support/typesAndConstants";
import { knownSearchPlatform, puuidPattern, searchPlayerKey } from "./searchModel";

export type RecentSearchPlayer = Pick<QuickSummoner, "id" | "gameName" | "tagLine" | "profileIconId" | "region" | "platformId"> & {
  pinned: boolean;
};

const limit = 20;
const sessionRecords = new Map<string, RecentSearchPlayer[]>();
const storageKey = (scope: string) => `leaguerift:match-recent-summoners:v3:${scope}`;

function validEntry(value: unknown): value is RecentSearchPlayer {
  if (!value || typeof value !== "object") return false;
  const player = value as Partial<RecentSearchPlayer>;
  return typeof player.id === "string" && puuidPattern.test(player.id)
    && typeof player.gameName === "string" && player.gameName.length > 0 && player.gameName.length <= 128
    && typeof player.pinned === "boolean"
    && (player.tagLine === undefined || typeof player.tagLine === "string")
    && (player.profileIconId === undefined || typeof player.profileIconId === "number")
    && (player.platformId === undefined || typeof player.platformId === "string")
    && (player.region === undefined || typeof player.region === "string");
}

export function readRecentSearchPlayers(scope: string): RecentSearchPlayer[] {
  if (!scope) return [];
  const warm = sessionRecords.get(scope);
  if (warm) return warm;
  let entries: RecentSearchPlayer[] = [];
  try {
    const payload: unknown = JSON.parse(localStorage.getItem(storageKey(scope)) ?? "[]");
    if (Array.isArray(payload)) entries = payload.filter(validEntry).slice(0, limit);
  } catch {
    // 损坏的存储仅影响本账号的近期访问。
  }
  sessionRecords.set(scope, entries);
  return entries;
}

function save(scope: string, entries: RecentSearchPlayer[]) {
  sessionRecords.set(scope, entries);
  try {
    localStorage.setItem(storageKey(scope), JSON.stringify(entries));
  } catch {
    // 存储受限时保留本次运行的记录。
  }
  return entries;
}

export function recordSearchVisit(scope: string, summoner: QuickSummoner): RecentSearchPlayer[] {
  const previous = readRecentSearchPlayers(scope);
  if (!scope || summoner.kind === "current" || !puuidPattern.test(summoner.id)
    || summoner.friend?.matchHistoryAvailable === false) return previous;
  const platformId = knownSearchPlatform(summoner.platformId) ?? summoner.platformId ?? undefined;
  const entry: RecentSearchPlayer = {
    id: summoner.id, gameName: summoner.gameName, tagLine: summoner.tagLine ?? undefined,
    profileIconId: summoner.profileIconId ?? undefined, region: summoner.region ?? undefined, platformId,
    pinned: false,
  };
  const key = searchPlayerKey(entry);
  const existing = previous.find((player) => searchPlayerKey(player) === key);
  entry.pinned = existing?.pinned ?? false;
  const remaining = previous.filter((player) => searchPlayerKey(player) !== key);
  const pinned = remaining.filter((player) => player.pinned);
  const recent = remaining.filter((player) => !player.pinned);
  return save(scope, [...pinned, entry, ...recent].slice(0, limit));
}

export function changeRecentSearchPlayer(scope: string, key: string, action: "pin" | "remove"): RecentSearchPlayer[] {
  const previous = readRecentSearchPlayers(scope);
  if (!scope) return previous;
  const entries = action === "remove"
    ? previous.filter((entry) => searchPlayerKey(entry) !== key)
    : previous.map((entry) => searchPlayerKey(entry) === key ? { ...entry, pinned: !entry.pinned } : entry);
  return save(scope, entries);
}
