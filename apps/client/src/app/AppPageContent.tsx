import { lazy, Suspense, type ComponentProps } from "react";
import type { AppPage } from "./navigation";
import { EmptyState } from "../ui/primitives";

const OverviewPage = lazy(() => import("../features/overview/OverviewPage").then((module) => ({ default: module.OverviewPage })));
const AchievementsRouteContainer = lazy(() => import("../features/achievements/AchievementsRouteContainer").then((module) => ({ default: module.AchievementsRouteContainer })));
const OngoingGamePage = lazy(() => import("../features/ongoing/OngoingGamePage").then((module) => ({ default: module.OngoingGamePage })));
const MatchHistoryPage = lazy(() => import("../features/matches/MatchHistoryPage").then((module) => ({ default: module.MatchHistoryPage })));
const BpSimulatorPage = lazy(() => import("../features/bp-simulator/BpSimulatorPage").then((module) => ({ default: module.BpSimulatorPage })));
const ToolsPage = lazy(() => import("../features/tools/ToolsPage").then((module) => ({ default: module.ToolsPage })));

type AppPageContentProps = {
  page: AppPage;
  overview: ComponentProps<typeof OverviewPage>;
  achievements?: ComponentProps<typeof AchievementsRouteContainer>;
  ongoing: ComponentProps<typeof OngoingGamePage>;
  matches: ComponentProps<typeof MatchHistoryPage>;
  tools: ComponentProps<typeof ToolsPage>;
};

export function AppPageContent({
  page,
  overview,
  achievements,
  ongoing,
  matches,
  tools,
}: AppPageContentProps) {
  return (
    <Suspense fallback={<PageFallback page={page}/>}>
      {page === "overview" && <OverviewPage {...overview}/>}
      {page === "achievements" && achievements && <AchievementsRouteContainer {...achievements}/>}
      {page === "ongoing" && <OngoingGamePage {...ongoing}/>}
      {page === "matches" && <MatchHistoryPage {...matches}/>}
      {page === "bp-simulator" && <BpSimulatorPage/>}
      {page === "tools" && <ToolsPage {...tools}/>}
    </Suspense>
  );
}

function PageFallback({ page }: { page: AppPage }) {
  const labels: Record<AppPage, string> = {
    overview: "概览",
    achievements: "成就系统",
    ongoing: "对局",
    matches: "战绩",
    "bp-simulator": "BP 模拟",
    tools: "工具栏",
  };
  return <EmptyState className="page-lazy-fallback" title={`正在加载${labels[page]}`} description="LeagueRift 正在准备当前模块"/>;
}
