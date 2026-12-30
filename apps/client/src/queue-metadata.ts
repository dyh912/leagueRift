import type { QueueCategory, QueueMetadata, RecentMatch } from "@leaguerift/game-bridge";
import { getQueueMetadata as getLcuQueueMetadata } from "./bridge";

import { gameDataLocaleCandidates, requestedGameDataLocale } from "./features/game-data/gameDataLocale";

export const queueRegistryCacheKey = "leaguerift:queue-registry:v2";
const legacyQueueCacheKey = "leaguerift:queue-metadata:v1";
const queueMetadataTtlMs = 12 * 60 * 60 * 1000;
const communityDragonQueuesUrls = gameDataLocaleCandidates().map((locale) => ({
  locale, url: `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/${locale}/v1/queues.json`,
}));

export const fallbackQueueNames: Record<number, string> = {
  0: "自定义模式",
  400: "匹配模式",
  420: "单双排",
  430: "匹配模式",
  440: "灵活组排",
  450: "极地大乱斗",
  700: "冠军杯赛",
  830: "人机模式",
  840: "人机模式",
  850: "人机模式",
  900: "无限火力",
  1020: "克隆模式",
  1300: "极限闪击",
  1400: "终极魔典",
  1700: "斗魂竞技场",
  1710: "斗魂竞技场",
  1810: "无尽狂潮",
  1820: "无尽狂潮",
  1830: "无尽狂潮",
  1840: "无尽狂潮",
  1900: "无限火力",
  2400: "海克斯大乱斗",
  3100: "自选模式",
  3110: "征召模式",
  3120: "全随机模式",
  3130: "竞技征召模式",
  3140: "练习工具",
  3200: "嚎哭深渊自选模式",
};

type QueueCache = {
  updatedAt: number;
  locale: string;
  queues: QueueMetadata[];
  cdragonQueues?: QueueMetadata[];
};

type QueueMetadataListener = () => void;

function numberField(value: unknown): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  if (typeof value === "string" && !value.trim()) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : undefined;
}

function stringField(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function cachedQueues(): QueueCache | undefined {
  try {
    window.localStorage.removeItem(legacyQueueCacheKey);
    const raw = window.localStorage.getItem(queueRegistryCacheKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<QueueCache>;
    if (parsed.locale !== requestedGameDataLocale() || !Array.isArray(parsed.queues) || typeof parsed.updatedAt !== "number") return undefined;
    return {
      updatedAt: parsed.updatedAt,
      locale: parsed.locale,
      queues: parsed.queues.filter(isQueueMetadata),
      cdragonQueues: parsed.cdragonQueues?.filter(isQueueMetadata),
    };
  } catch {
    return undefined;
  }
}

function writeCache(queues: QueueMetadata[], cdragonQueues: QueueMetadata[]) {
  try {
    window.localStorage.setItem(queueRegistryCacheKey, JSON.stringify({
      updatedAt: Date.now(),
      locale: requestedGameDataLocale(),
      queues,
      cdragonQueues,
    } satisfies QueueCache));
  } catch {
    // 无痕或受限环境下本地存储可能被禁用。
  }
}

function isQueueCategory(value: unknown): value is QueueCategory {
  return typeof value === "string" && [
    "ranked",
    "normal",
    "aram",
    "arena",
    "custom",
    "bot",
    "entertainment",
    "practice",
    "unknown",
  ].includes(value);
}

function isQueueMetadata(value: unknown): value is QueueMetadata {
  const queue = objectValue(value);
  return Boolean(queue && typeof queue.queueId === "number");
}

function queueValue(value: Record<string, unknown>): Record<string, unknown> | undefined {
  return objectValue(value.queue) ?? objectValue(objectValue(value.gameData)?.queue);
}

function normalizeQueue(raw: unknown, source: QueueMetadata["source"]): QueueMetadata | undefined {
  const item = objectValue(raw);
  if (!item) return undefined;
  const queue = queueValue(item);
  const queueId = numberField(item.id)
    ?? numberField(item.queueId)
    ?? numberField(item.gameQueueConfigId)
    ?? numberField(queue?.id);
  if (queueId === undefined) return undefined;
  const name = stringField(item.name)
    ?? stringField(item.queueName)
    ?? stringField(queue?.name);
  const description = stringField(item.description)
    ?? stringField(item.queueDescription)
    ?? stringField(item.detailedDescription)
    ?? stringField(queue?.description)
    ?? stringField(queue?.detailedDescription);
  const gameMode = stringField(item.gameMode) ?? stringField(queue?.gameMode);
  const gameType = stringField(item.gameType) ?? stringField(queue?.gameType);
  const gameTypeConfigId = numberField(item.gameTypeConfigId)
    ?? numberField(queue?.gameTypeConfigId)
    ?? numberField(queue?.gameTypeConfig);
  const category = isQueueCategory(item.category)
    ? item.category
    : classifyQueue({ queueId, name, description, gameMode, gameType, gameTypeConfigId });
  const ranked = typeof item.ranked === "boolean"
    ? item.ranked
    : typeof item.isRanked === "boolean"
      ? item.isRanked
      : typeof queue?.ranked === "boolean"
        ? queue.ranked
        : typeof queue?.isRanked === "boolean"
          ? queue.isRanked
          : category === "ranked";
  return {
    queueId,
    name,
    description,
    shortName: stringField(item.shortName) ?? stringField(queue?.shortName),
    mapId: numberField(item.mapId) ?? numberField(queue?.mapId),
    gameMode,
    gameType,
    gameTypeConfigId,
    mapIconUri: stringField(item.mapIconUri) ?? stringField(queue?.mapIconUri),
    category,
    ranked,
    communityDragonName: stringField(item.communityDragonName) ?? (source === "cdragon" ? name : undefined),
    isEnabled: typeof item.isEnabled === "boolean" ? item.isEnabled : undefined,
    isVisible: typeof item.isVisible === "boolean" ? item.isVisible : undefined,
    isCustom: typeof item.isCustom === "boolean" ? item.isCustom : undefined,
    isLimitedTimeQueue: typeof item.isLimitedTimeQueue === "boolean" ? item.isLimitedTimeQueue : undefined,
    queueAvailability: stringField(item.queueAvailability),
    gameSelectPriority: numberField(item.gameSelectPriority),
    gameSelectCategory: stringField(item.gameSelectCategory),
    gameSelectModeGroup: stringField(item.gameSelectModeGroup),
    source,
  };
}

function mergeQueues(sources: QueueMetadata[][]): QueueMetadata[] {
  const byId = new Map<number, QueueMetadata>();
  for (const source of sources) {
    for (const queue of source) {
      const existing = byId.get(queue.queueId);
      byId.set(queue.queueId, {
        ...existing,
        ...Object.fromEntries(Object.entries(queue).filter(([, value]) => value !== undefined)),
        queueId: queue.queueId,
        name: queue.source === "lcu" ? queue.name : queue.name ?? existing?.name,
        description: queue.description ?? existing?.description,
        shortName: queue.shortName ?? existing?.shortName,
        mapId: queue.mapId ?? existing?.mapId,
        gameMode: queue.gameMode ?? existing?.gameMode,
        gameType: queue.gameType ?? existing?.gameType,
        gameTypeConfigId: queue.gameTypeConfigId ?? existing?.gameTypeConfigId,
        mapIconUri: queue.mapIconUri ?? existing?.mapIconUri,
        category: queue.category ?? existing?.category,
        ranked: queue.ranked ?? existing?.ranked,
        source: queue.source,
      });
    }
  }
  return [...byId.values()];
}

function fallbackQueue(queueId: number, gameMode?: string, mapId?: number): QueueMetadata {
  const category = classifyQueue({ queueId, name: fallbackQueueNames[queueId], gameMode, mapId });
  return {
    queueId,
    name: fallbackQueueNames[queueId],
    mapId,
    gameMode,
    category,
    ranked: category === "ranked",
    source: "fallback",
  };
}

function textForClassify(input: {
  name?: string;
  description?: string;
  gameMode?: string;
  gameType?: string;
}): string {
  return [
    input.name,
    input.description,
    input.gameMode,
    input.gameType,
  ].filter(Boolean).join(" ").toLowerCase();
}

export function classifyQueue(input: {
  queueId: number;
  mapId?: number;
  name?: string;
  description?: string;
  gameMode?: string;
  gameType?: string;
  gameTypeConfigId?: number;
}): QueueCategory {
  const mode = input.gameMode?.toUpperCase() ?? "";
  const gameType = input.gameType?.toUpperCase() ?? "";
  const text = textForClassify(input);
  if (
    [420, 440].includes(input.queueId) ||
    text.includes("ranked") ||
    text.includes("排位") ||
    text.includes("单双") ||
    text.includes("灵活组排") ||
    text.includes("5人排位")
  ) return "ranked";
  if (input.queueId === 3140 || mode === "PRACTICETOOL" || text.includes("练习")) return "practice";
  if (
    [0, 3100, 3110, 3120, 3130, 3200].includes(input.queueId) ||
    gameType.includes("CUSTOM") ||
    (input.gameTypeConfigId !== undefined && input.gameTypeConfigId >= 3100 && input.gameTypeConfigId <= 3200) ||
    text.includes("自定义") ||
    text.includes("custom")
  ) return "custom";
  if (
    [830, 840, 850].includes(input.queueId) ||
    text.includes("人机") ||
    text.includes("coop") ||
    text.includes("intro bot") ||
    text.includes("beginner bot") ||
    text.includes("intermediate bot")
  ) return "bot";
  if (
    [1700, 1710].includes(input.queueId) ||
    input.mapId === 30 ||
    mode === "CHERRY" ||
    text.includes("斗魂") ||
    text.includes("arena")
  ) return "arena";
  if (
    [450, 2400].includes(input.queueId) ||
    input.mapId === 12 ||
    mode === "ARAM" ||
    text.includes("大乱斗") ||
    text.includes("aram")
  ) return "aram";
  if (
    [900, 1010, 1020, 1300, 1400, 1810, 1820, 1830, 1840, 1900].includes(input.queueId) ||
    ["URF", "ARURF", "ONEFORALL", "ULTBOOK", "NEXUSBLITZ", "STRAWBERRY"].includes(mode) ||
    input.mapId === 21 ||
    input.mapId === 33 ||
    text.includes("无限火力") ||
    text.includes("克隆") ||
    text.includes("终极魔典") ||
    text.includes("极限闪击") ||
    text.includes("无尽狂潮")
  ) return "entertainment";
  if (
    [400, 430].includes(input.queueId) ||
    text.includes("匹配") ||
    text.includes("normal") ||
    text.includes("quickplay") ||
    text.includes("blind pick") ||
    text.includes("draft pick")
  ) return "normal";
  return "unknown";
}

export class QueueRegistry {
  private queues = new Map<number, QueueMetadata>();
  private listeners = new Set<QueueMetadataListener>();
  private inflight?: Promise<void>;

  constructor() {
    const cache = cachedQueues();
    if (cache?.queues.length) this.replace(cache.queues, false);
  }

  subscribe(listener: QueueMetadataListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getAll(): QueueMetadata[] {
    return [...this.queues.values()];
  }

  resolve(queueId: number, gameMode?: string, mapId?: number): QueueMetadata {
    return this.queues.get(queueId) ?? fallbackQueue(queueId, gameMode, mapId);
  }

  resolveMatch(match: RecentMatch): QueueMetadata {
    const metadata = this.resolve(match.queueId, match.gameMode, match.mapId);
    const category = match.queueCategory
      ?? metadata.category
      ?? classifyQueue({
        queueId: match.queueId,
        mapId: match.mapId,
        name: match.queueName ?? metadata.name,
        description: match.queueDescription ?? metadata.description,
        gameMode: match.gameMode,
        gameType: match.gameType,
        gameTypeConfigId: match.gameTypeConfigId ?? metadata.gameTypeConfigId,
      });
    return {
      ...metadata,
      queueId: match.queueId,
      name: match.queueName ?? metadata.name,
      description: match.queueDescription ?? metadata.description,
      mapId: match.mapId || metadata.mapId,
      gameMode: match.gameMode || metadata.gameMode,
      gameType: match.gameType || metadata.gameType,
      gameTypeConfigId: match.gameTypeConfigId ?? metadata.gameTypeConfigId,
      mapIconUri: metadata.mapIconUri,
      category,
      ranked: match.queueRanked ?? metadata.ranked ?? category === "ranked",
      source: match.queueSource ?? metadata.source,
    };
  }

  refresh(): Promise<void> {
    if (this.inflight) return this.inflight;
    const cache = cachedQueues();
    this.inflight = this.loadFresh(cache).finally(() => { this.inflight = undefined; });
    return this.inflight;
  }

  private async loadFresh(cache?: QueueCache) {
    // 持久化队列注册表仅作为初始种子；无论 TTL 是否过期，都必须
    // 查询当前客户端的 LCU，仅 CDragon 数据可复用 12 小时元数据缓存。
    const lcuQueues = (await getLcuQueueMetadata().catch(() => []))
      .map((queue) => normalizeQueue(queue, "lcu"))
      .filter((queue): queue is QueueMetadata => Boolean(queue));
    if (lcuQueues.length) this.replace(mergeQueues([this.getAll(), lcuQueues]), true);
    const cachedDragon = cache && Date.now() - cache.updatedAt < queueMetadataTtlMs
      ? cache.cdragonQueues ?? [] : [];
    const cdragonQueues = cachedDragon.length ? cachedDragon : await loadCommunityDragonQueues().catch(() => []);
    const queues = mergeQueues([cdragonQueues, lcuQueues]);
    if (queues.length) {
      this.replace(queues, true);
      writeCache(queues, cdragonQueues);
    }
  }

  private replace(queues: QueueMetadata[], notify: boolean) {
    this.queues = new Map(queues.map((queue) => [queue.queueId, queue]));
    if (notify) {
      for (const listener of this.listeners) listener();
    }
  }
}

async function loadCommunityDragonQueues(): Promise<QueueMetadata[]> {
  for (const { url, locale } of communityDragonQueuesUrls) {
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) continue;
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) continue;
      const queues = payload
        .map((item) => {
          const normalized = normalizeQueue(item, "cdragon");
          if (normalized && locale !== requestedGameDataLocale()) return { ...normalized, name: undefined, communityDragonName: undefined, shortName: undefined, description: undefined };
          return normalized;
        })
        .filter((queue): queue is QueueMetadata => Boolean(queue));
      if (queues.length) return queues;
    } catch {
      // 尝试下一个 CommunityDragon 语言环境或回退至缓存数据。
    }
  }
  return [];
}

export { QueueRegistry as QueueMetadataService };
export const queueMetadataService = new QueueRegistry();
