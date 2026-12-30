import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  define: {
    __LEAGUERIFT_FREE_EDITION__: JSON.stringify(true),
  },
  plugins: [react()],
  server: {
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    target: "es2022",
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, "/");
          if (normalized.includes("/node_modules/")) {
            if (/\/node_modules\/(?:react-markdown|remark-[^/]+|micromark(?:-[^/]+)?|unified|(?:mdast|hast|unist)-util-[^/]+|vfile(?:-[^/]+)?)\//.test(normalized)) {
              return "vendor-markdown";
            }
            if (normalized.includes("/react/") || normalized.includes("/react-dom/") || normalized.includes("/scheduler/")) {
              return "vendor-react";
            }
            if (normalized.includes("/@tauri-apps/")) return "vendor-tauri";
            return "vendor";
          }
          if (normalized.includes("/src/game-data.ts")) return "shared-game-data";
          if (normalized.includes("/src/match-cache.ts")) return "shared-match-cache";
          if (normalized.includes("/src/features/matches/CopyRiotIdButton")) return "shared-match-ui";
          if (normalized.includes("/src/features/matches/MatchDetailPanel")) return "match-detail";
          if (normalized.endsWith("/src/features/overview/OverviewPage.tsx")) return "page-overview";
          if (normalized.endsWith("/src/features/matches/MatchHistoryPage.tsx")) return "page-matches";
          if (normalized.endsWith("/src/features/ongoing/OngoingGamePage.tsx")) return "page-ongoing";
          if (normalized.endsWith("/src/features/settings/SettingsPage.tsx")) return "page-settings";
          return undefined;
        },
      },
    },
  },
});
