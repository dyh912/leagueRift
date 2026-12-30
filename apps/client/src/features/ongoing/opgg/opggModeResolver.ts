import type { OpggMode } from "./opggAssistant.types";

const modeMap: Record<string, OpggMode> = {
  CLASSIC: "ranked",
  ARAM: "aram",
  CHERRY: "arena",
  KIWI: "hextech_aram",
  NEXUSBLITZ: "nexus_blitz",
  URF: "urf",
  ARURF: "urf",
};

export function resolveOpggMode(gameMode?: string | null): OpggMode | undefined {
  if (!gameMode) return undefined;
  return modeMap[gameMode.trim().toUpperCase()];
}

export function opggModeLabel(mode: OpggMode): string {
  switch (mode) {
    case "ranked": return "经典排位";
    case "aram": return "大乱斗";
    case "arena": return "斗魂竞技场";
    case "hextech_aram": return "海克斯大乱斗";
    case "nexus_blitz": return "极限闪击";
    case "urf": return "无限火力";
  }
}
