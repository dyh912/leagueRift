import type {
  MatchCoreDetail,
  MatchDetail,
  MatchTimelineDetail,
} from "@leaguerift/game-bridge";

export interface MatchDetailState {
  core?: MatchCoreDetail;
  coreLoading: boolean;
  coreError?: string;
  timeline?: MatchTimelineDetail;
  timelineLoading: boolean;
  timelineError?: string;
}

export type MatchDetailAction =
  | { type: "core/request" }
  | { type: "core/success"; core: MatchCoreDetail }
  | { type: "core/failure"; error: string }
  | { type: "timeline/request" }
  | { type: "timeline/settled" }
  | { type: "timeline/success"; timeline: MatchTimelineDetail }
  | { type: "timeline/failure"; error: string }
  | { type: "reset"; core?: MatchCoreDetail };

export function toMatchCoreDetail(detail: MatchDetail | MatchCoreDetail): MatchCoreDetail {
  return {
    gameId: detail.gameId,
    platformId: detail.platformId,
    gameSource: detail.gameSource,
    game: detail.game,
  };
}

export function createMatchDetailState(core?: MatchCoreDetail): MatchDetailState {
  return {
    core,
    coreLoading: false,
    timeline: undefined,
    timelineLoading: false,
  };
}

export function matchDetailStateReducer(state: MatchDetailState, action: MatchDetailAction): MatchDetailState {
  switch (action.type) {
    case "core/request":
      return { ...state, coreLoading: true, coreError: undefined };
    case "core/success":
      return {
        ...state,
        core: action.core,
        coreLoading: false,
        coreError: undefined,
        timeline: state.core?.gameId === action.core.gameId ? state.timeline : undefined,
        timelineError: state.core?.gameId === action.core.gameId ? state.timelineError : undefined,
      };
    case "core/failure":
      return { ...state, coreLoading: false, coreError: action.error };
    case "timeline/request":
      return { ...state, timelineLoading: true, timelineError: undefined };
    case "timeline/settled":
      return { ...state, timelineLoading: false };
    case "timeline/success":
      return { ...state, timeline: action.timeline, timelineLoading: false, timelineError: undefined };
    case "timeline/failure":
      return { ...state, timelineLoading: false, timelineError: action.error };
    case "reset":
      return createMatchDetailState(action.core);
  }
}

export function composeMatchDetail(
  core: MatchCoreDetail | undefined,
  timeline: MatchTimelineDetail | undefined,
): MatchDetail | undefined {
  if (!core || !timeline) return undefined;
  return {
    ...core,
    timelineSource: timeline.timelineSource,
    timeline: timeline.timeline,
  };
}
