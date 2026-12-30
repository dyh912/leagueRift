import { emptyJungleDiagnostics, type JungleAnalysisState } from "./jungleAnalysisRuntime";
export { clearJungleAnalysisCache, jungleAnalysisCacheKey, jungleAnalysisCacheTtlMs, jungleDetailIdsFromMatches, loadJungleAnalysisCache, normalizePuuidKey, saveJungleAnalysisCache, jungleTimelineSampleLimit } from "./jungleAnalysisRuntime";
export type { JungleAnalysisByPuuid, JungleAnalysisState } from "./jungleAnalysisRuntime";
export type { JungleGameAnalysis, JungleLaneWeights, JungleCampCounts, JungleFirstClearSideDetail, JungleEarlyGankSideDetail, JungleMapSample, JungleAggregate, JungleChampionAggregate, JunglePathingProfile, JungleStyleSummary, JungleRoleInput } from "./jungle/analysis/types";
export { normalizeJunglePosition, isSummonersRiftJungle, isSummonersRiftJungleMatch, jungleDetailParticipants, resolveJungleDetailParticipant, isJungleDetailParticipant } from "./jungle/analysis/jungleRoles";
export { analyzeJungleGame } from "./jungle/analysis/analyzeSingleGame";
export { aggregateAnalyses, countSummaryJungleSamples, analyzeJunglePathingProfile } from "./jungle/analysis/aggregateJungleGames";
export { getMapPreference, buildJungleStyleSummary, buildJunglePreferenceViewModel } from "./jungle/viewmodel/JunglePreferenceBuilder";

export function emptyJungleAnalysisState(): JungleAnalysisState {
  return {
    matches: [],
    details: [],
    loading: false,
    loaded: false,
    status: "idle",
    diagnostics: emptyJungleDiagnostics(),
  };
}
