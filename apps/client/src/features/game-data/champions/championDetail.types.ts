import type { RichGameDataDescription } from "../display/richDescription";
import type { GameDataMissingReason } from "../gameData.diagnostics";
export type ChampionAbilitySlot = "P" | "Q" | "W" | "E" | "R";
export interface ChampionAbilityVM {
  slot: ChampionAbilitySlot;
  name: string;
  iconCandidates: string[];
  description?: RichGameDataDescription;
  cooldowns?: number[];
  costs?: string[];
  range?: string;
  raw?: unknown;
}
export interface ChampionDetailVM {
  championId: number;
  passive?: ChampionAbilityVM;
  abilities: ChampionAbilityVM[];
}
export interface ChampionDetailMetadata {
  gameVersion: string;
  locale?: string;
  source: "lcu";
  detail: ChampionDetailVM;
}
export interface ChampionDetailResult { metadata?: ChampionDetailMetadata; missingReason?: GameDataMissingReason }
