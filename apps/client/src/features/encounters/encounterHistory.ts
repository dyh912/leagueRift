import {
  normalizeEncounterMatch, hasEncounterParticipantResult,
  type EncounteredGameRecord, type EncounterPage, type EncounterSummary,
  type MatchCoreDetail, type MatchDetail, type EncounterMatchParticipant,
} from "@leaguerift/game-bridge";
import { getMatchCoreDetail } from "../../bridge";
import { championName, queueName } from "../../game-data";
import { getChampionIcon, getLaneIcon } from "../../shared/assets/lolAssetResolver";
import { loadMatchCoreCache, loadMatchDetailCache } from "../../match-cache";

export type EncounterParticipantViewModel = EncounterMatchParticipant & {
  championName: string;
  championIconUrl: string;
  laneIconUrl?: string;
};
export type EncounterGameViewModel = {
  record: EncounteredGameRecord;
  detailsAvailable: boolean;
  loading?: boolean;
  isArena?: boolean;
  queueLabel: string;
  dateLabel: string;
  relation: "ally" | "enemy" | "unknown";
  self?: EncounterParticipantViewModel;
  target?: EncounterParticipantViewModel;
};
export type EncounterHistoryPage = EncounterPage;

const normalizedPuuid = (value: string) => value.trim().toLowerCase();
function dateLabel(timestamp: number): string {
  const date = new Date(timestamp > 10_000_000_000 ? timestamp : timestamp * 1_000);
  if (Number.isNaN(date.getTime())) return "未知时间";
  return `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function participantView(player?: EncounterMatchParticipant): EncounterParticipantViewModel | undefined {
  return player && {
    ...player,
    championName: championName(player.championId),
    championIconUrl: getChampionIcon(player.championId),
    laneIconUrl: player.lane ? getLaneIcon(player.lane) : undefined,
  };
}

export function buildEncounterGameViewModel(
  record: EncounteredGameRecord,
  detail: MatchCoreDetail | MatchDetail | undefined,
): EncounterGameViewModel {
  const fallback: EncounterGameViewModel = {
    record,
    detailsAvailable: false,
    queueLabel: record.queueType || "共同对局",
    dateLabel: dateLabel(record.encounteredAt),
    relation: record.relation === "teammate" ? "ally" : record.relation === "opponent" ? "enemy" : "unknown",
  };
  if (!detail || String(detail.gameId) !== record.gameId) return fallback;
  const game = normalizeEncounterMatch(detail);
  if (game.gameId !== record.gameId) return fallback;
  const self = participantView(game.participants.find(player => normalizedPuuid(player.puuid) === normalizedPuuid(record.selfPuuid)));
  const target = participantView(game.participants.find(player => normalizedPuuid(player.puuid) === normalizedPuuid(record.targetPuuid)));
  return {
    ...fallback,
    detailsAvailable: hasEncounterParticipantResult(self) && hasEncounterParticipantResult(target),
    isArena: game.isArena,
    queueLabel: game.queueId === undefined ? fallback.queueLabel : queueName(game.queueId, game.gameMode, game.hasAugments, game.mapId),
    dateLabel: dateLabel(game.startedAt ?? record.encounteredAt),
    relation: self?.teamIdentifier && target?.teamIdentifier
      ? self.teamIdentifier === target.teamIdentifier ? "ally" : "enemy" : fallback.relation,
    self,
    target,
  };
}

function cachedView(record: EncounteredGameRecord): EncounterGameViewModel | undefined {
  const details = [
    loadMatchDetailCache({ platformId: record.platformId, gameId: record.gameId }),
    loadMatchCoreCache({ platformId: record.platformId, gameId: record.gameId }),
  ];
  return details.map(detail => buildEncounterGameViewModel(record, detail)).find(view => view.detailsAvailable);
}

const inFlight = new Map<string, Promise<EncounterGameViewModel>>();
export async function loadEncounterGameViewModel(record: EncounteredGameRecord): Promise<EncounterGameViewModel> {
  const cached = cachedView(record);
  if (cached) return cached;
  const key = `${record.platformId}:${record.gameId}:${record.selfPuuid}:${record.targetPuuid}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const request = (async () => {
    for (const expectedSource of ["sgp", "lcu"] as const) {
      try {
        const detail = await getMatchCoreDetail({
          gameId: record.gameId, platformId: record.platformId,
          puuid: record.selfPuuid, expectedSource,
        }, "low", { acceptCached: candidate => buildEncounterGameViewModel(record, candidate).detailsAvailable });
        const view = buildEncounterGameViewModel(record, detail);
        if (view.detailsAvailable) return view;
      } catch {
        // 保留该同局记录；不可用字段并不等同于零 KDA 数据。
      }
    }
    return buildEncounterGameViewModel(record, undefined);
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
}

/** 限制当前页读取量，并在每场对局加载完成时增量更新记录行。 */
export async function loadEncounterGameViews(
  records: EncounteredGameRecord[],
  onView?: (view: EncounterGameViewModel) => void,
  cancelled?: () => boolean,
): Promise<EncounterGameViewModel[]> {
  const results: EncounterGameViewModel[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, records.length) }, async () => {
    while (cursor < records.length && !cancelled?.()) {
      const index = cursor++;
      const view = await loadEncounterGameViewModel(records[index]!);
      results[index] = view;
      onView?.(view);
    }
  }));
  return results;
}

export async function preloadEncounterGameDetails(records: EncounteredGameRecord[]): Promise<void> {
  await loadEncounterGameViews(records);
}
export function encounterSummaryHasGames(summary?: EncounterSummary): boolean {
  return Boolean(summary && summary.total > 0);
}
