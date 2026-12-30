import type { MatchDetail, MatchDetailRequest } from "@leaguerift/game-bridge";
import { getMatchCoreDetail, getMatchTimeline } from "../../bridge";
import { loadMatchDetailCache } from "../../match-cache";
import { jungleAnalysisCacheTtlMs } from "./jungleAnalysisRuntime";
import type { JungleDetailBatch } from "./loadJungleAnalysis";

const samples = new Map<string, { expiresAt: number; pending: Promise<JungleDetailBatch> }>();
export function clearJungleDetailSamples() { samples.clear(); }

async function loadSample(gameId: string, context: Omit<MatchDetailRequest, "gameId">): Promise<JungleDetailBatch> {
  const key = `${(context.platformId ?? "unknown").toUpperCase()}:${gameId}:${context.expectedSource ?? "auto"}`;
  const cached = samples.get(key);
  if (cached && cached.expiresAt > Date.now()) return { ...await cached.pending, detailRequests: 0, timelineRequests: 0 };
  const pending = fetchSample(gameId, context);
  samples.set(key, { expiresAt: Date.now() + jungleAnalysisCacheTtlMs, pending });
  if (samples.size > 512) samples.delete(samples.keys().next().value!);
  try {
    const result = await pending;
    if (!result.details.length) samples.delete(key);
    return result;
  } catch (error) { samples.delete(key); throw error; }
}
async function fetchSample(gameId: string, context: Omit<MatchDetailRequest, "gameId">): Promise<JungleDetailBatch> {
  const accepts = (value: { gameId: string; gameSource: string }) => value.gameId === gameId && (!context.expectedSource || value.gameSource === context.expectedSource);
  const cached = loadMatchDetailCache({ platformId: context.platformId ?? "unknown", gameId });
  if (cached && accepts(cached) && (cached.timeline as { frames?: unknown[] })?.frames?.length) {
    return { details: [cached], detailsLoaded: 1, timelinesLoaded: 1, timelinesFailed: 0, detailRequests: 0, timelineRequests: 0 };
  }
  const request = { ...context, gameId };
  const [core, timeline] = await Promise.allSettled([
    getMatchCoreDetail(request, "prefetch", { acceptCached: accepts }), getMatchTimeline(request, "prefetch"),
  ]);
  const usable = timeline.status === "fulfilled" && Boolean((timeline.value.timeline as { frames?: unknown[] })?.frames?.length);
  const details: MatchDetail[] = core.status === "fulfilled" && accepts(core.value) && timeline.status === "fulfilled" && usable
    ? [{ ...core.value, timelineSource: timeline.value.timelineSource, timeline: timeline.value.timeline }] : [];
  return { details, detailsLoaded: core.status === "fulfilled" ? 1 : 0, timelinesLoaded: usable ? 1 : 0, timelinesFailed: usable ? 0 : 1, detailRequests: 1, timelineRequests: 1 };
}

/** 本地分析不依赖云端写入，每场采样对局仅拉取一份核心详情与一份时间轴。 */
export async function loadJungleMatchDetails(ids: string[], context: Omit<MatchDetailRequest, "gameId">): Promise<JungleDetailBatch> {
  const result: JungleDetailBatch = { details: [], detailsLoaded: 0, timelinesLoaded: 0, timelinesFailed: 0, detailRequests: 0, timelineRequests: 0 };
  await Promise.all(ids.map(async (gameId) => {
    const sample = await loadSample(gameId, context);
    result.details.push(...sample.details);
    result.detailsLoaded += sample.detailsLoaded;
    result.timelinesLoaded += sample.timelinesLoaded;
    result.timelinesFailed += sample.timelinesFailed;
    result.detailRequests! += sample.detailRequests ?? 0;
    result.timelineRequests! += sample.timelineRequests ?? 0;
  }));
  return result;
}
