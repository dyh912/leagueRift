import type { QueueMetadata, RecentMatch } from "@leaguerift/game-bridge";

/** 仅作启动策略，并非队列名称注册表；调用方可提供更新后的配置。 */
export const BUILTIN_SUPPORTED_QUEUE_IDS = [
  420, 440, 430, 450, 480, 1700, 1750, 490, 1900, 900, 2300, 2400,
  4210, 4220, 4240, 4250, 4260,
] as const;

export interface SupportedQueueContext {
  configuredQueueIds?: readonly number[];
  currentQueueId?: number;
  history?: readonly RecentMatch[];
}

export function isObservedQueue(queueId: number, context: SupportedQueueContext): boolean {
  return context.currentQueueId === queueId || Boolean(context.history?.some((match) => match.queueId === queueId));
}

export function isPresentableQueue(queue: QueueMetadata, context: SupportedQueueContext): boolean {
  if (!Number.isSafeInteger(queue.queueId) || queue.queueId <= 0) return false;
  // 即使观测到云顶之弈（TFT），也不属于 LeagueRift 英雄联盟战绩域。
  if (queue.gameMode?.toUpperCase().startsWith("TFT") || queue.mapId === 22) return false;
  // 真实观测到的当前或历史对局可保留已下线或禁用的英雄联盟队列。
  if (isObservedQueue(queue.queueId, context)) return true;
  if (queue.isVisible === false || queue.isEnabled === false || queue.queueAvailability === "PlatformDisabled") return false;
  return (context.configuredQueueIds ?? BUILTIN_SUPPORTED_QUEUE_IDS).includes(queue.queueId);
}

/** 只有策略配置与真实观测记录才会生成候选队列，仅存在于注册表中不会自动加入。 */
export function supportedQueues(registry: readonly QueueMetadata[], context: SupportedQueueContext): QueueMetadata[] {
  const configured = [...new Set(context.configuredQueueIds ?? BUILTIN_SUPPORTED_QUEUE_IDS)];
  const byId = new Map(registry.map((queue) => [queue.queueId, queue]));
  for (const match of context.history ?? []) {
    const existing = byId.get(match.queueId);
    byId.set(match.queueId, {
      queueId: match.queueId,
      source: match.queueSource ?? "fallback",
      ...existing,
      gameMode: existing?.gameMode || match.gameMode,
      mapId: existing?.mapId && existing.mapId > 0 ? existing.mapId : match.mapId,
    });
  }
  const dynamic = [...new Set([
    // 与 Akari 一致，当前队列注入必须依赖真实的 LCU 注册表条目。
    ...(registry.some((queue) => queue.queueId === context.currentQueueId && queue.source === "lcu") ? [context.currentQueueId!] : []),
    ...(context.history ?? []).map((match) => match.queueId),
  ])].filter((id) => !configured.includes(id));
  dynamic.sort((a, b) => {
    if (a === context.currentQueueId) return -1;
    if (b === context.currentQueueId) return 1;
    return (byId.get(a)?.gameSelectPriority ?? Infinity) - (byId.get(b)?.gameSelectPriority ?? Infinity) || a - b;
  });
  return [...configured, ...dynamic].flatMap((id) => {
    const queue = byId.get(id);
    return queue && isPresentableQueue(queue, context) ? [queue] : [];
  });
}
