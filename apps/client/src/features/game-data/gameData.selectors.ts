import type {
  ChampionMetadata,
  GameDataMetadata,
  PerkMetadata,
} from "@leaguerift/game-bridge";
import { getGameDataSnapshot } from "./GameDataStore";
import type { GameDataSnapshot } from "./gameData.types";

function byId<T>(id: number | undefined, values: Record<number, T>): T | undefined {
  return id === undefined || !Number.isFinite(id) ? undefined : values[id];
}

export function getChampion(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): ChampionMetadata | undefined {
  return byId(id, source.champions);
}

export function getItem(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.items);
}

export function getPerk(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): PerkMetadata | undefined {
  return byId(id, source.perks);
}

export function getPerkStyle(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.perkStyles);
}

export function getSummonerSpell(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.summonerSpells);
}

export function getAugment(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.augments);
}

export function getQueue(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.queues);
}

export function getMap(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.maps);
}

export function getGameModeMutator(id: number | undefined, source: GameDataSnapshot = getGameDataSnapshot()): GameDataMetadata | undefined {
  return byId(id, source.gameModeMutators);
}

