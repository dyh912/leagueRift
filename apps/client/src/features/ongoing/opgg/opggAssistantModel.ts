import type { CurrentGamePlayer, CurrentGameSnapshot } from "@leaguerift/game-bridge";
import type { OngoingOpggSettings } from "../ongoingSettings";
import { championName } from "../../../game-data";
import { builtinDraftChampion } from "../../draft-champions/championCatalogue";
import { resolveOpggMode } from "./opggModeResolver";
import { resolveOpggPosition } from "./opggPositionResolver";
import type {
  OpggChampionAssistantRequest,
  OpggMatchup,
  OpggMode,
  OpggPosition,
  OpggRequestContext,
} from "./opggAssistant.types";

export function currentOngoingPlayer(snapshot?: CurrentGameSnapshot): CurrentGamePlayer | undefined {
  return snapshot?.teams
    .flatMap((team) => team.players)
    .find((player) => player.isCurrentUser || (Boolean(snapshot.localPuuid) && player.puuid === snapshot.localPuuid));
}

export function buildOpggRequestContext(
  snapshot: CurrentGameSnapshot | undefined,
  settings: OngoingOpggSettings,
  manualPosition?: OpggPosition,
  championNames?: ReadonlyMap<number, string>,
): OpggRequestContext | undefined {
  const player = currentOngoingPlayer(snapshot);
  const mode = resolveOpggMode(snapshot?.gameMode);
  if (!mode) {
    return snapshot ? {
      championId: player?.championId ?? 0,
      position: "none",
      mode: "ranked",
      region: settings.region,
      tier: settings.tier,
      unsupportedReason: "当前模式暂未支持 OP.GG 英雄分析",
    } : undefined;
  }
  const position = mode === "ranked" ? manualPosition ?? resolveOpggPosition(player?.position, mode) : "none";
  return {
    championId: player?.championId ?? 0,
    position: position ?? "none",
    mode,
    region: settings.region,
    tier: settings.tier,
    championName: player?.championId ? opggChampionName(player.championId, championNames) : undefined,
    detectedPosition: resolveOpggPosition(player?.position, mode),
  };
}

export function isOpggRequestReady(context?: OpggRequestContext): context is OpggRequestContext & OpggChampionAssistantRequest {
  return Boolean(context && context.championId > 0 && !context.unsupportedReason && (context.mode !== "ranked" || context.position !== "none"));
}

export function splitMatchups(matchups: readonly OpggMatchup[]) {
  return {
    difficult: [...matchups]
      .filter((entry) => entry.currentChampionWinRate < 0.5)
      .sort((left, right) => left.currentChampionWinRate - right.currentChampionWinRate || right.games - left.games),
    favorable: [...matchups]
      .filter((entry) => entry.currentChampionWinRate > 0.5)
      .sort((left, right) => right.currentChampionWinRate - left.currentChampionWinRate || right.games - left.games),
  };
}

export function shouldAutoApply(lastAutoAppliedKey: string | undefined, nextKey: string): boolean {
  return lastAutoAppliedKey !== nextKey;
}

export function formatOpggPercent(value?: number): string {
  return typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "—";
}

export function formatOpggTier(tier?: number): string {
  if (tier === 0) return "OP";
  return tier && tier > 0 ? `T${tier}` : "—";
}

export function opggChampionName(id: number, names?: ReadonlyMap<number, string>): string {
  return names?.get(id) ?? builtinDraftChampion(id)?.name ?? championName(id);
}

export function modePositionLabel(mode: OpggMode, position: OpggPosition): string {
  return mode === "ranked" ? position : "none";
}
