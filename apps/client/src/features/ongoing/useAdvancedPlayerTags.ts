import { useEffect, useState } from "react";
import { getFullMatchDetail, getMatchCoreDetail } from "../../bridge";
import { loadMatchDetailCache, loadMatchCoreCache, loadMatchTimelineCache, saveMatchDetailCache } from "../../match-cache";
import { OngoingJungleAnalysisQueue } from "./OngoingJungleAnalysisQueue";
import { analyzeAdvancedPlayerStats, type AdvancedPlayerStats } from "./advancedPlayerStats";
import { buildPlayerCardTags, type PlayerCardTagSettings } from "./playerCardTags";
import type { CurrentGamePlayerCardVM } from "./currentGameViewModel";
import type { MatchDetail } from "@leaguerift/game-bridge";
const queue = new OngoingJungleAnalysisQueue(1);
const results = new Map<string, { stats: AdvancedPlayerStats; updatedAt: number }>();
const subscriptions = new Map<string, Set<(stats: AdvancedPlayerStats) => void>>();
const TTL = 10 * 60_000;
const MAX_SAMPLES = 5;
const MAX_RESULTS = 64;

export function useAdvancedPlayerTags(player: CurrentGamePlayerCardVM, settings: PlayerCardTagSettings, active: boolean) {
  const [result, setResult] = useState<{ key: string; stats: AdvancedPlayerStats }>();
  const samples = [...new Map(player.jungleSourceMatches.map((m) => [m.gameId, m])).values()].slice(0, MAX_SAMPLES);
  const ids = samples.map((sample) => sample.gameId);
  const platformId = player.platformId ?? "unknown";
  const hasSummarySoloKills = Boolean(player.cardTags?.some((tag) => tag.type === "solo-kills"));
  const needsSoloKillsTimeline = settings.showSoloKillsTag && !hasSummarySoloKills;
  const needsEasyGankTimeline = settings.showEasyGankTag && player.position !== "JUNGLE" && player.position !== "UNKNOWN";
  const hasSummaryDamageTaken = Boolean(player.cardTags?.some((tag) => tag.type === "team-damage-taken-share"));
  const needsDamageTaken = settings.showAverageTeamDamageTakenTag && !hasSummaryDamageTaken;
  const needsTimeline = needsSoloKillsTimeline || needsEasyGankTimeline;
  const key = JSON.stringify([platformId, player.puuid, samples.map((sample) => [sample.gameId, sample.historySource]), needsTimeline]);
  const enabled = active && Boolean(player.puuid) && !player.puuid.startsWith("unknown-")
    && !player.matchHistory.loading && !player.matchHistory.deepLoading
    && (needsTimeline || needsDamageTaken);
  useEffect(() => {
    if (!enabled || !ids.length) return;
    const listener = (stats: AdvancedPlayerStats) => setResult({ key, stats });
    const listeners = subscriptions.get(key) ?? new Set();
    listeners.add(listener); subscriptions.set(key, listeners);
    const timer = setTimeout(() => {
      const cached = results.get(key);
      if (cached && Date.now() - cached.updatedAt < TTL) { listener(cached.stats); return; }
      queue.enqueue({ key, run: async () => {
        const details: MatchDetail[] = [];
        for (const sample of samples) {
          // 已排队或已卸载的卡片不得继续扫描旧对局的样本。
          if (!subscriptions.get(key)?.size) break;
          const { gameId, historySource: expectedSource } = sample;
          const cacheKey = { platformId, gameId };
          const accepts = (value: MatchDetail | import("@leaguerift/game-bridge").MatchCoreDetail) =>
            value.gameId === gameId && (!expectedSource || value.gameSource === expectedSource);
          let detail = loadMatchDetailCache(cacheKey);
          if (detail && !accepts(detail)) detail = undefined;
          const cachedCore = loadMatchCoreCache(cacheKey), timeline = loadMatchTimelineCache(cacheKey);
          const core = cachedCore && accepts(cachedCore) ? cachedCore : undefined;
          if (!detail && core) detail = { ...core, timelineSource: timeline?.timelineSource ?? "none", timeline: timeline?.timeline ?? {} };
          if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
            const request = { platformId, gameId, puuid: player.puuid, expectedSource };
            if (needsTimeline && !Array.isArray(detail?.timeline.frames)) {
              try {
                const loaded = await getFullMatchDetail(request, "background");
                if (accepts(loaded)) { detail = loaded; saveMatchDetailCache({ platformId, detail }); }
              } catch { /* 缺失数据不计入统计样本。 */ }
            } else if (!detail) {
              try {
                const loaded = await getMatchCoreDetail(request, "background", { acceptCached: accepts });
                if (accepts(loaded)) detail = { ...loaded, timelineSource: "none", timeline: {} };
              } catch { /* 仅依赖核心数据的标签不需要时间线。 */ }
            }
          }
          if (detail) details.push(detail);
        }
        return analyzeAdvancedPlayerStats(details, player.puuid);
      }, onSuccess: (stats) => {
        if (Object.values(stats.coverage).some((count) => count > 0)) {
          results.delete(key); results.set(key, { stats, updatedAt: Date.now() });
          while (results.size > MAX_RESULTS) results.delete(results.keys().next().value!);
        }
        subscriptions.get(key)?.forEach((notify) => notify(stats));
      }, onError: () => {} });
    }, 350);
    return () => { clearTimeout(timer); listeners.delete(listener); if (!listeners.size) subscriptions.delete(key); };
  }, [key, enabled, needsTimeline]);
  const stats = result?.key === key ? result.stats : undefined;
  const allowedTypes = [
    needsEasyGankTimeline ? "easy-gank" : null,
    needsSoloKillsTimeline ? "solo-kills" : null,
    needsDamageTaken ? "team-damage-taken-share" : null,
  ];
  const tags = stats ? buildPlayerCardTags({
    puuid: player.puuid, isSelf: player.isCurrentUser, side: player.side, summoner: null, savedInfo: null,
    premadeTeamId: null, position: player.position, settings,
    playerStats: { summary: { count: ids.length, wins: 0, losses: 0, winRate: 0, winningStreak: 0, losingStreak: 0, flashOnD: 0, flashOnF: 0, ...stats,
      metricSampleCounts: { "solo-kills": stats.coverage.soloKills, "team-damage-taken-share": stats.coverage.damageTaken, "easy-gank": stats.coverage.earlyJungleDeaths } } },
  }).filter((tag) => allowedTypes.includes(tag.type)) : [];
  return { tags };
}
