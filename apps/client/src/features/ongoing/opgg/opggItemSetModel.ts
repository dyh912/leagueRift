import type { GameDataSnapshot } from "../../game-data/gameData.types";
import type { ApplyOpggItemSetRequest, OpggChampionAssistantVM } from "./opggAssistant.types";

export function buildOpggItemSetRequest(data: OpggChampionAssistantVM, championName: string, gameData: Pick<GameDataSnapshot, "items">): ApplyOpggItemSetRequest {
  const groups = [
    ["starter", data.items.starter], ["boots", data.items.boots],
    ["core", data.items.core], ["situational", [...(data.items.prismatic ?? []), ...data.items.last]],
  ] as const;
  return {
    championId: data.champion.id, mode: data.meta.mode, championName,
    blocks: groups.map(([type, builds]) => ({ type, itemIds: [...new Set(builds.flatMap((build) => build.ids))].filter((id) => Number.isInteger(id) && id > 0 && Boolean(gameData.items[id])) })).filter((block) => block.itemIds.length > 0),
  };
}

export function opggItemSetUid(request: Pick<ApplyOpggItemSetRequest, "championId" | "mode">): string {
  return `leaguerift-opgg-${request.championId}-${request.mode}`;
}
