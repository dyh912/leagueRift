import type { QueueMetadata, RecentMatch } from "@leaguerift/game-bridge";
import { fallbackQueueNames } from "../../queue-metadata";
import { getQueueMapIconCandidates } from "../../shared/assets/lolAssetResolver";
import { isObservedQueue, supportedQueues, type SupportedQueueContext } from "./supportedQueues";

const gameModeNames: Record<string, string> = {
  CLASSIC: "召唤师峡谷", ARAM: "极地大乱斗", CHERRY: "斗魂竞技场",
  URF: "无限火力", ARURF: "无限火力", ONEFORALL: "克隆模式", ULTBOOK: "终极魔典",
  NEXUSBLITZ: "极限闪击", STRAWBERRY: "无尽狂潮", PRACTICETOOL: "练习工具",
};
const text = (value?: string) => value?.trim() || undefined;

export function resolveQueueDisplayName(queue: QueueMetadata, match?: Pick<RecentMatch, "queueName">, observed = false): string | undefined {
  return text(match?.queueName)
    ?? (queue.source === "lcu" ? text(queue.name) ?? text(queue.shortName) : undefined)
    ?? text(queue.communityDragonName)
    ?? (queue.source === "cdragon" ? text(queue.name) ?? text(queue.shortName) : undefined)
    ?? fallbackQueueNames[queue.queueId]
    ?? gameModeNames[queue.gameMode?.toUpperCase() ?? ""]
    ?? (observed ? `未知模式（ID ${queue.queueId}）` : undefined);
}

export interface GeneralQueuePresentation {
  kind: "general";
  value: "all" | "category:ranked" | "category:normal";
  labelText: string;
  group: "通用模式";
  candidates: string[];
}
export interface QueuePresentation {
  kind: "queue";
  value: `queue:${number}`;
  queueId: number;
  labelText: string;
  group: "游戏模式";
  candidates: string[];
}

export function buildQueuePresentations(registry: readonly QueueMetadata[], context: SupportedQueueContext, mapAssets: Record<string, string> = {}): (GeneralQueuePresentation | QueuePresentation)[] {
  const generalCandidates = getQueueMapIconCandidates(undefined, mapAssets);
  const general: GeneralQueuePresentation[] = [
    { kind: "general", value: "all", labelText: "所有模式", group: "通用模式", candidates: generalCandidates },
    { kind: "general", value: "category:ranked", labelText: "排位模式", group: "通用模式", candidates: generalCandidates },
    { kind: "general", value: "category:normal", labelText: "普通模式", group: "通用模式", candidates: generalCandidates },
  ];
  const games = supportedQueues(registry, context).flatMap<QueuePresentation>((queue) => {
    const match = context.history?.find((item) => item.queueId === queue.queueId && text(item.queueName));
    const labelText = resolveQueueDisplayName(queue, match, isObservedQueue(queue.queueId, context));
    return labelText ? [{ kind: "queue", queueId: queue.queueId, value: `queue:${queue.queueId}`, labelText,
      group: "游戏模式", candidates: getQueueMapIconCandidates(queue, mapAssets) }] : [];
  });
  return [...general, ...games];
}
