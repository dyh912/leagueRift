import type {
  ChampionMetadata,
  GameDataMetadata,
  PerkMetadata,
} from "@leaguerift/game-bridge";

export interface GameDataSnapshot {
  mapAssets?: Record<string, string>;
  version?: string;
  locale?: string;
  collectionLocales?: Partial<Record<GameDataCollection, string>>;
  entryMetadata?: import("@leaguerift/game-bridge").GameDataRegistry["entryMetadata"];
  collectionVersions?: Partial<Record<GameDataCollection, string>>;
  champions: Record<number, ChampionMetadata>;
  items: Record<number, GameDataMetadata>;
  perks: Record<number, PerkMetadata>;
  perkStyles: Record<number, GameDataMetadata>;
  summonerSpells: Record<number, GameDataMetadata>;
  augments: Record<number, GameDataMetadata>;
  queues: Record<number, GameDataMetadata>;
  maps: Record<number, GameDataMetadata>;
  gameModeMutators: Record<number, GameDataMetadata>;
  sources: Partial<Record<GameDataCollection, GameDataSource>>;
}

export type GameDataCollection = import("@leaguerift/game-bridge").GameDataCollection;

export type GameDataSource = import("@leaguerift/game-bridge").GameDataEntryProvenance["source"];
