import type { FriendRankingEntry, GameClientState } from "@leaguerift/game-bridge";
import { navigationItems, type AppPage } from "../navigation";

// 应用主壳层启动常量与状态映射辅助函数。
export const initialClient: GameClientState = {
  phase: "unavailable",
  connectionStatus: "disconnected",
  autoConnect: false,
  pollIntervalMs: 2_000,
  installations: [],
  connectableClients: [],
  updatedAt: new Date().toISOString(),
};

const appSearchParams = typeof window !== "undefined"
  ? new URLSearchParams(window.location.search)
  : undefined;
const mockMode = import.meta.env.DEV ? appSearchParams?.get("mock") ?? "" : "";
export const fullTestMockMode = mockMode === "full";
export const ongoingMockMode = mockMode === "ongoing" || fullTestMockMode;
export const ongoingMockStartPage = parseMockStartPage();

function parseMockStartPage(): AppPage {
  const page = appSearchParams?.get("page");
  if (fullTestMockMode && page && navigationItems.some((item) => item.id === page)) {
    return page as AppPage;
  }
  return page === "matches" ? "matches" : fullTestMockMode ? "overview" : "ongoing";
}

export function friendPreloadRank(friend: FriendRankingEntry): number {
  const availability = friend.availability.toLowerCase();
  const status = friend.gameStatus.toLowerCase();
  if (friend.isCurrentUser) return 0;
  if (availability === "chat" || availability === "online") return 1;
  if (status.includes("game") || status.includes("对局")) return 2;
  if (availability === "away" || availability === "dnd") return 3;
  return 4;
}
