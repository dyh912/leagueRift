export type OpggMode = "ranked" | "aram" | "arena" | "nexus_blitz" | "urf" | "hextech_aram";
export type OpggPosition = "top" | "jungle" | "mid" | "adc" | "support" | "none";
export type OpggRegion = "global" | "kr" | "na" | "euw" | "eune" | "br" | "jp" | "lan" | "las" | "oce" | "tr" | "ru" | "ph" | "sg" | "th" | "tw" | "vn";
export type OpggTier = "all" | "ibsg" | "gold_plus" | "platinum_plus" | "emerald_plus" | "diamond_plus" | "master" | "master_plus" | "grandmaster" | "challenger";
export type OpggFreshness = "live" | "cache" | "stale-cache";

export interface OpggStatistic {
  play: number;
  wins?: number;
  winRate?: number;
  pickRate?: number;
}

export interface OpggMatchup {
  championId: number;
  currentChampionWinRate: number;
  games: number;
}

export interface OpggRuneBuild extends OpggStatistic {
  primaryPageId: number;
  primaryRuneIds: number[];
  secondaryPageId: number;
  secondaryRuneIds: number[];
  statModIds: number[];
}

export interface OpggSpellBuild extends OpggStatistic {
  ids: number[];
}

export interface OpggSkillBuild extends OpggStatistic {
  ids: number[];
  order: number[];
}

export interface OpggItemBuild extends OpggStatistic {
  ids: number[];
}

export interface OpggSynergy extends OpggStatistic {
  championId: number;
}

export interface OpggAugmentBuild extends OpggStatistic {
  ids: number[];
  rarity: number;
}

/** 来自独立 KIWI 内容接口的评分，而非胜率。 */
export interface OpggKiwiAugment {
  id: number;
  tier?: number;
  performance?: number;
  popular?: number;
}

export interface OpggMetadataDto {
  versions: string[];
  tiers: string[];
  supportedRegions?: string[];
  supportedModes?: string[];
}

export interface ApplyOpggItemSetRequest {
  championId: number;
  mode: OpggMode;
  championName: string;
  blocks: Array<{
    type: "starter" | "boots" | "core" | "situational";
    itemIds: number[];
  }>;
}

export interface OpggDataMeta {
  developmentFixture?: boolean;
  source: "op.gg";
  fetchedAt: number;
  freshness: OpggFreshness;
  version: string;
  region: string;
  mode: OpggMode;
  position: OpggPosition;
  tier: string;
}

export interface OpggChampionStats {
  id: number;
  tier?: number;
  tierRank?: number;
  winRate?: number;
  pickRate?: number;
  banRate?: number;
  sampleSize?: number;
  averagePlace?: number;
  firstPlaceRate?: number;
}

export interface OpggRankings {
  meta: OpggDataMeta;
  rows: Array<OpggChampionStats & { position: OpggPosition }>;
}

export type OpggRankingsRequest = Pick<OpggChampionAssistantRequest, "mode" | "region" | "tier" | "version">;

export interface OpggChampionAssistantVM {
  meta: OpggDataMeta;
  champion: OpggChampionStats;
  matchups: {
    difficult: OpggMatchup[];
    favorable: OpggMatchup[];
  };
  runes: OpggRuneBuild[];
  spells: OpggSpellBuild[];
  skills: OpggSkillBuild[];
  items: {
    starter: OpggItemBuild[];
    boots: OpggItemBuild[];
    core: OpggItemBuild[];
    last: OpggItemBuild[];
    prismatic?: OpggItemBuild[];
  };
  synergies: OpggSynergy[];
  augments?: OpggAugmentBuild[];
  kiwiAugments?: OpggKiwiAugment[];
}

export interface OpggChampionAssistantRequest {
  championId: number;
  position: OpggPosition;
  mode: OpggMode;
  region: OpggRegion;
  tier: OpggTier;
  version?: string;
}

export interface ApplyOpggRuneRequest {
  championId: number;
  primaryStyleId: number;
  selectedPerkIds: number[];
  subStyleId: number;
  pageName: string;
}

export interface ApplyOpggSummonerSpellsRequest {
  championId?: number;
  spellIds: [number, number];
  flashPosition: "auto" | "d" | "f";
}

export interface OpggRequestContext extends OpggChampionAssistantRequest {
  championName?: string;
  detectedPosition?: OpggPosition;
  unsupportedReason?: string;
}
