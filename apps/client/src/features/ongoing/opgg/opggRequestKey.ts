import type { OpggChampionAssistantRequest } from "./opggAssistant.types";

export function opggRequestKey(request?: Partial<OpggChampionAssistantRequest>): string {
  return [
    request?.championId ?? "",
    request?.mode ?? "",
    request?.position ?? "",
    request?.region ?? "",
    request?.tier ?? "",
    request?.version ?? "latest",
  ].join(":");
}

export function opggApplyKey(request: Pick<OpggChampionAssistantRequest, "championId" | "position" | "mode"> & Partial<Pick<OpggChampionAssistantRequest, "region" | "tier">>, version: string): string {
  return `${request.championId}:${request.position}:${request.mode}:${request.region ?? "global"}:${request.tier ?? "all"}:${version}`;
}
