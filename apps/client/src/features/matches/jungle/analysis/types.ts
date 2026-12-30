import type { JungleMapLane } from "../../JunglePreferenceViewModel";

export type Json = Record<string, unknown>;
export type Lane = JungleMapLane;
export type Camp = "blue" | "wolves" | "red" | "raptors";
export type TeamSide = "blue" | "red";
export type PreferenceKind = Lane | "topMid" | "midBot" | "balanced";
export type ObjectiveKey = "dragon" | "voidgrubs" | "herald" | "baron";

export interface DetailPlayer extends Json {
  identity: Json;
  stats: Json;
}

export interface MapPosition {
  x: number;
  y: number;
  lane?: Lane;
}

export interface CampStart {
  camp: Camp;
  side: TeamSide;
}

export interface JungleObjectives {
  dragons: number;
  voidgrubs: number;
  heralds: number;
  barons: number;
  soloDragons: number;
  soloDragonSamples?: number;
  complete?: boolean;
  gotFirstDragon?: boolean;
  firstTimes: Partial<Record<ObjectiveKey, number>>;
}

export interface JungleGameAnalysis {
  gameId: string;
  championId: number;
  teamId: number;
  topZoneWeightSum: number;
  midZoneWeightSum: number;
  botZoneWeightSum: number;
  totalZoneWeightSum: number;
  topGanks: number;
  midGanks: number;
  botGanks: number;
  startCamp?: CampStart;
  level3Gank: boolean;
  level4Gank: boolean;
  earlyGankKnown?: boolean;
  level3GankPositions: MapPosition[];
  level4GankPositions: MapPosition[];
  objectives: JungleObjectives;
  minutePositions: MapPosition[];
  gankPositions: MapPosition[];
}

export interface CampCounts {
  blue: number;
  wolves: number;
  red: number;
  raptors: number;
}

export interface TeamFirstClearStats {
  games: number;
  own: CampCounts;
  invade: CampCounts;
}

export interface LaneCounts {
  top: number;
  mid: number;
  bot: number;
}

export interface EarlyGankStats {
  games: number;
  level3: number;
  level4: number;
  level3Lanes: LaneCounts;
  level4Lanes: LaneCounts;
}

export interface JungleLaneWeights {
  top: number;
  mid: number;
  bot: number;
}

export interface JungleCampCounts {
  blue: number;
  wolves: number;
  red: number;
  raptors: number;
}

export interface JungleFirstClearSideDetail {
  side: TeamSide;
  games: number;
  own: JungleCampCounts;
  invade: JungleCampCounts;
}

export interface JungleEarlyGankSideDetail {
  side: TeamSide;
  games: number;
  level3: number;
  level4: number;
}

export interface JungleMapSample {
  x: number;
  y: number;
  lane: JungleMapLane;
}


export interface ObjectiveAggregate {
  sampleSize: number;
  firstDragonSamples: number;
  firstDragonRate: number;
  soloDragonRate: number | null;
  avgDragons: number | null;
  avgVoidgrubs: number | null;
  avgHeralds: number | null;
  avgBarons: number | null;
  firstTimes: Partial<Record<ObjectiveKey, number>>;
}

export interface JungleAggregate {
  games: number;
  topZoneWeightSum: number;
  midZoneWeightSum: number;
  botZoneWeightSum: number;
  totalZoneWeightSum: number;
  avgTopZonePercentage: number;
  avgMidZonePercentage: number;
  avgBotZonePercentage: number;
  topGanks: number;
  midGanks: number;
  botGanks: number;
  firstClear: {
    blue: TeamFirstClearStats;
    red: TeamFirstClearStats;
  };
  earlyGank: {
    overall: EarlyGankStats;
    blue: EarlyGankStats;
    red: EarlyGankStats;
  };
  objectives: ObjectiveAggregate;
  minutePositions: MapPosition[];
  gankPositions: MapPosition[];
  level3GankPositions: MapPosition[];
  level4GankPositions: MapPosition[];
}

export interface JungleChampionAggregate {
  lastPlayedAt: number;
  championId: number;
  games: number;
  stats: JungleAggregate;
}

export interface JunglePathingProfile {
  currentGame?: JungleAggregate;
  currentGameId?: string;
  overall?: JungleAggregate;
  currentChampion?: JungleAggregate;
  currentChampionId?: number;
  /**
   * 每个英雄对应一份聚合结果，与当前英雄同样限制最多 20 场。
   * Akari 基于此构建标签栏，因此排序规则为“已分析场次最多优先”而非“最近优先”。
   */
  byChampion: JungleChampionAggregate[];
  timelineSamples: number;
  summaryJungleSamples: number;
}

export interface JungleStyleSummary {
  sampleCount: number;
  title: string;
  mapText: string;
  firstClearText: string;
  earlyText: string;
  objectiveText: string;
  shortText: string;
}

export interface JungleRoleInput {
  mapId?: number;
  gameMode?: string;
  gameType?: string;
  teamPosition?: string;
  position?: string;
  spellIds?: readonly number[];
}
