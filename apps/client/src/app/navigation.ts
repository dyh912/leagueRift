import type { LeagueRiftIconName } from "../ui/LeagueRiftIcon";

export type AppPage =
  | "overview"
  | "achievements"
  | "ongoing"
  | "matches"
  | "bp-simulator"
  | "tools";

export interface NavigationItem {
  id: AppPage;
  label: string;
  description: string;
  icon: LeagueRiftIconName;
  requiresLeague?: boolean;
}

export const navigationItems: NavigationItem[] = [
  { id: "overview", label: "概览", description: "账号与客户端状态", icon: "overview" },
  { id: "ongoing", label: "对局", description: "选人、加载与十人速览", icon: "ongoing", requiresLeague: true },
  { id: "matches", label: "战绩", description: "历史分页与完整单局分析", icon: "matches", requiresLeague: true },
  { id: "bp-simulator", label: "BP 模拟", description: "单人阵容禁用与选择练习", icon: "ongoing" },
  { id: "tools", label: "工具栏", description: "对局自动化、玩家标记、MCP 与 AI 教练", icon: "tools" },
];

export const pageMeta: Record<AppPage, [string, string]> = {
  overview: ["LeagueRift", "概览"],
  achievements: ["LeagueRift", "成就系统"],
  ongoing: ["实时对局", "对局速览"],
  matches: ["竞技数据", "战绩与对局分析"],
  "bp-simulator": ["BP 模拟", "单人阵容练习"],
  tools: ["实用工具", "工具栏"],
};
