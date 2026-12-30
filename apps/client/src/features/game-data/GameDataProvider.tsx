import { createContext, useContext, type PropsWithChildren } from "react";
import { EMPTY_GAME_DATA_SNAPSHOT, useGameData } from "./GameDataStore";
import type { GameDataSnapshot } from "./gameData.types";

const GameDataContext = createContext<GameDataSnapshot>(EMPTY_GAME_DATA_SNAPSHOT);

export function GameDataProvider({ children }: PropsWithChildren) {
  const snapshot = useGameData();
  return <GameDataContext.Provider value={snapshot}>{children}</GameDataContext.Provider>;
}

export function useGameDataContext(): GameDataSnapshot {
  return useContext(GameDataContext);
}
