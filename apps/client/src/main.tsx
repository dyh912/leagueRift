import { markDesktopPerformance, startDesktopPerformanceMonitor } from "./performance/DesktopPerformanceMonitor";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LeagueRiftApp } from "./app/LeagueRiftApp";
import { GameDataProvider } from "./features/game-data/GameDataProvider";
import "../styles.css";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./ui/primitives.css";

startDesktopPerformanceMonitor();
const root = createRoot(document.getElementById("root")!);
markDesktopPerformance("startup", "react-render-scheduled");

root.render(
  <StrictMode>
    <GameDataProvider>
      <LeagueRiftApp />
    </GameDataProvider>
  </StrictMode>,
);
