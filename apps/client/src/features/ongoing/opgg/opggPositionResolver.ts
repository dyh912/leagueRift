import type { OpggMode, OpggPosition } from "./opggAssistant.types";

const positionMap: Record<string, OpggPosition> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  MID: "mid",
  BOTTOM: "adc",
  BOT: "adc",
  DUO_CARRY: "adc",
  UTILITY: "support",
  SUPPORT: "support",
  DUO_SUPPORT: "support",
};

export function resolveOpggPosition(position?: string | null, mode?: OpggMode): OpggPosition | undefined {
  if (mode && mode !== "ranked") return "none";
  if (!position) return undefined;
  return positionMap[position.trim().toUpperCase()];
}

export function opggPositionLabel(position?: OpggPosition): string {
  switch (position) {
    case "top": return "上路";
    case "jungle": return "打野";
    case "mid": return "中路";
    case "adc": return "下路";
    case "support": return "辅助";
    case "none": return "无分路";
    default: return "未知分路";
  }
}
