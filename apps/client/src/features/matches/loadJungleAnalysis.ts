import type { MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { analyzeJungleGame, analyzeJunglePathingProfile } from "./jungleAnalysisService";
import { emptyJungleDiagnostics, jungleDetailIdsFromMatches, latestJungleSummaries, isJungleSummary, type JungleAnalysisDiagnostics } from "./jungleAnalysisRuntime";
import { JUNGLE_DETAIL_CONCURRENCY, JUNGLE_HISTORY_SUMMARY_COUNT, JUNGLE_MAX_DETAIL_COUNT, JUNGLE_PROFILE_MAX_SUMMARY_SCAN, JUNGLE_LIVE_MAX_SUMMARY_SCAN, type JungleAnalysisScope } from "./jungleSampling";

export type JungleDetailBatch = { details: MatchDetail[]; detailsLoaded: number; timelinesLoaded: number; timelinesFailed: number; detailRequests?: number; timelineRequests?: number };

export async function loadJungleAnalysis(options: {
  sourceMatches: RecentMatch[];
  puuid: string;
  scope?: JungleAnalysisScope;
  detailLimit?: number;
  concurrency?: number;
  loadSummaries: (offset: number, count: number) => Promise<RecentMatch[]>;
  loadDetails: (ids: string[], summaries: RecentMatch[]) => Promise<MatchDetail[] | JungleDetailBatch>;
  onProgress?: (diagnostics: JungleAnalysisDiagnostics) => void;
  onPartial?: (summaries: RecentMatch[], details: MatchDetail[]) => void;
  isCurrent?: () => boolean;
}) {
  const limit = Math.min(JUNGLE_MAX_DETAIL_COUNT, Math.max(1, Math.trunc(options.detailLimit || JUNGLE_MAX_DETAIL_COUNT)));
  const batchSize = Math.min(JUNGLE_DETAIL_CONCURRENCY, Math.max(1, Math.trunc(options.concurrency || JUNGLE_DETAIL_CONCURRENCY)));
  const current = () => options.isCurrent?.() ?? true;
  let summaries: RecentMatch[] = [];
  let summaryRequests = 0;
  if (options.scope === "profile") {
    for (let offset = 0; offset < JUNGLE_PROFILE_MAX_SUMMARY_SCAN && current(); offset += JUNGLE_HISTORY_SUMMARY_COUNT) {
      summaryRequests++;
      const page = (await options.loadSummaries(offset, JUNGLE_HISTORY_SUMMARY_COUNT)).slice(0, JUNGLE_HISTORY_SUMMARY_COUNT);
      if (!page.length) {
        if (offset === 0) summaries = latestJungleSummaries(options.sourceMatches, JUNGLE_PROFILE_MAX_SUMMARY_SCAN);
        break;
      }
      summaries = latestJungleSummaries([...summaries, ...page], JUNGLE_PROFILE_MAX_SUMMARY_SCAN);
      if (summaries.filter(isJungleSummary).length >= limit || page.length < JUNGLE_HISTORY_SUMMARY_COUNT) break;
    }
  } else {
    summaries = latestJungleSummaries(options.sourceMatches, JUNGLE_LIVE_MAX_SUMMARY_SCAN);
    for (let offset = summaries.length >= JUNGLE_HISTORY_SUMMARY_COUNT ? summaries.length : 0;
      offset < JUNGLE_LIVE_MAX_SUMMARY_SCAN && current() && summaries.filter(isJungleSummary).length < limit;) {
      const count = Math.min(JUNGLE_HISTORY_SUMMARY_COUNT, JUNGLE_LIVE_MAX_SUMMARY_SCAN - offset);
      summaryRequests++;
      const fetched = (await options.loadSummaries(offset, count)).slice(0, count);
      if (!current()) break;
      const previousCount = summaries.length;
      summaries = latestJungleSummaries([...summaries, ...fetched], JUNGLE_LIVE_MAX_SUMMARY_SCAN);
      offset += count;
      if (fetched.length < count || (offset > count && summaries.length === previousCount)) break;
    }
  }
  const diagnostics = { ...emptyJungleDiagnostics(), detailLimit: limit, summariesLoaded: summaries.length, jungleSummaryCount: summaries.filter(isJungleSummary).length };
  const details: MatchDetail[] = [];
  let detailRequests = 0, timelineRequests = 0;
  const ids = jungleDetailIdsFromMatches(summaries, limit, options.scope);
  let lastProgress = -Infinity;
  const publish = () => {
    const now = performance.now();
    if (now - lastProgress < 125) return;
    lastProgress = now;
    options.onProgress?.({ ...diagnostics });
  };
  publish();
  for (let offset = 0; offset < ids.length && current(); offset += batchSize) {
    const batchIds = ids.slice(offset, offset + batchSize);
    diagnostics.detailsRequested += batchIds.length;
    publish();
    const result = await options.loadDetails(batchIds, summaries);
    if (!current()) break;
    const loaded = Array.isArray(result) ? result : result.details;
    detailRequests += Array.isArray(result) ? batchIds.length : result.detailRequests ?? batchIds.length;
    timelineRequests += Array.isArray(result) ? batchIds.length : result.timelineRequests ?? batchIds.length;
    diagnostics.detailsLoaded += Array.isArray(result) ? result.length : result.detailsLoaded;
    diagnostics.timelinesLoaded += Array.isArray(result) ? result.filter((detail) => Array.isArray((detail.timeline as { frames?: unknown[] })?.frames) && (detail.timeline as { frames: unknown[] }).frames.length > 0).length : result.timelinesLoaded;
    diagnostics.timelinesFailed += Array.isArray(result) ? batchIds.length - diagnosticsForBatch(loaded) : result.timelinesFailed;
    for (const detail of loaded) {
      const match = summaries.find((match) => match.gameId === detail.gameId);
      // 详情级别的参与者与 PUUID 解析结果仍保持权威。
      if (batchIds.includes(detail.gameId) && !details.some((item) => item.gameId === detail.gameId) && analyzeJungleGame(detail, match, options.puuid)) details.push(detail);
    }
    options.onPartial?.(summaries, [...details]);
    publish();
  }
  return { summaries, details, diagnostics, summaryRequests, detailRequests, timelineRequests, profile: analyzeJunglePathingProfile({ matches: summaries, details, puuid: options.puuid }), requestedDetailCount: diagnostics.detailsRequested, scannedSummaryCount: summaries.length };
}

function diagnosticsForBatch(details: MatchDetail[]) {
  return details.filter((detail) => Array.isArray((detail.timeline as { frames?: unknown[] })?.frames) && (detail.timeline as { frames: unknown[] }).frames.length > 0).length;
}
