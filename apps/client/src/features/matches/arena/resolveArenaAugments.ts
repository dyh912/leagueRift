import {
  arenaAugmentId,
  loadArenaAugmentRegistry,
} from "../../static-data/arena/arenaAugmentRegistry";
import type { ArenaAugmentView, ResolvedArenaAugmentSlot } from "../../static-data/arena/arenaAugmentTypes";

type Json = Record<string, unknown>;

const arenaQueueIds = new Set([1700, 1710]);

function object(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function number(value: unknown): number | undefined {
  if (value === "" || value === null || value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function arrayIds(value: unknown): number[] {
  return Array.isArray(value)
    ? value
        .map(arenaAugmentId)
        .filter((id): id is number => id !== undefined)
    : [];
}

function keyVariants(index: number): string[] {
  return [
    `playerAugment${index}`,
    `PlayerAugment${index}`,
    `player_augment_${index}`,
    `augment${index}`,
  ];
}

function augmentSlotId(participant: unknown, index: number): number | undefined {
  const root = object(participant);
  const challenges = object(root.challenges);
  const stats = object(root.stats);
  const containers = [root, challenges, stats];
  for (const container of containers) {
    for (const key of keyVariants(index)) {
      const id = arenaAugmentId(container[key]);
      if (id !== undefined) return id;
    }
  }
  return undefined;
}

export function isArenaMatch(match?: unknown): boolean {
  const item = object(match);
  const queueId = number(item.queueId);
  const mapId = number(item.mapId);
  const gameMode = text(item.gameMode).toUpperCase();
  const queueCategory = text(item.queueCategory).toLowerCase();
  const queueName = text(item.queueName).toLowerCase();
  const queueDescription = text(item.queueDescription).toLowerCase();

  return queueCategory === "arena"
    || (queueId !== undefined && arenaQueueIds.has(queueId))
    || mapId === 30
    || gameMode === "CHERRY"
    || queueName.includes("arena")
    || queueName.includes("斗魂")
    || queueDescription.includes("arena")
    || queueDescription.includes("斗魂");
}

export function readArenaAugmentIds(participant: unknown): number[] {
  const root = object(participant);
  const directIds = arrayIds(root.augmentIds);
  if (directIds.length) return directIds.slice(0, 6);

  return Array.from({ length: 6 }, (_, index) => augmentSlotId(participant, index + 1))
    .filter((id): id is number => id !== undefined);
}

export function resolveArenaAugmentsSync(
  participant: unknown,
  registry?: ReadonlyMap<number, ArenaAugmentView>,
): ResolvedArenaAugmentSlot[] {
  return readArenaAugmentIds(participant).slice(0, 6).map((augmentId, index) => ({
    slot: index + 1,
    augmentId,
    augment: registry?.get(augmentId),
  }));
}

export async function resolveArenaAugments(participant: unknown): Promise<ResolvedArenaAugmentSlot[]> {
  const registry = await loadArenaAugmentRegistry();
  return resolveArenaAugmentsSync(participant, registry);
}
