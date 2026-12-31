import type { GameDataMetadata } from "@leaguerift/game-bridge";
import type { GameDataSource } from "../gameData.types";
import type { GameDataMissingReason } from "../gameData.diagnostics";
import type { RichGameDataDescription } from "./richDescription";
export type GameDataDensity = "compact" | "summary" | "detail";
export interface GameDataDisplayProps {
  id: number;
  density?: GameDataDensity;
  metadata?: GameDataMetadata;
  className?: string;
}
export interface GameDataRefVM { id: number }
export interface RichGameDataVM {
  id: number;
  name: string;
  iconCandidates: string[];
  description?: RichGameDataDescription;
  source: GameDataSource;
  locale?: string;
  gameVersion?: string;
  missingReason?: GameDataMissingReason;
}
export interface ItemStatVM { description: RichGameDataDescription }
export interface ItemEffectVM { name?: string; description: RichGameDataDescription }
export interface ItemReferenceVM { id: number; name: string; iconCandidates: string[]; price?: number; priceTotal?: number; detail?: ItemDetailVM }
export interface ItemDetailVM extends RichGameDataVM {
  price?: number;
  priceTotal?: number;
  stats: ItemStatVM[];
  passives: ItemEffectVM[];
  active?: ItemEffectVM;
  from: ItemReferenceVM[];
  to: ItemReferenceVM[];
}
export interface SummonerSpellDetailVM extends RichGameDataVM {
  cooldowns: number[];
  summonerLevel?: number;
  gameModes: string[];
}
export interface PerkDetailVM extends RichGameDataVM { isStyle: boolean; styleName?: string }
export interface AugmentDetailVM extends RichGameDataVM { rarity?: string }
