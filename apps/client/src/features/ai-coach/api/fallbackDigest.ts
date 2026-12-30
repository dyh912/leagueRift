import type {
  AiCoachPublicConfig,
  AnalyzeMatchRequest,
  AnalyzeMatchResponse,
  CoachVoiceCue,
  DeathEventDigest,
  MatchReviewDigest,
} from "./types";

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fmtTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** 构造浏览器预览模式下的演示语音教练提示 */
export function buildFallbackDemoCue(scenario: "objective" | "cs" | "death"): CoachVoiceCue {
  const map: Record<"objective" | "cs" | "death", { category: string; time: number; label: string; text: string }> = {
    objective: {
      category: "objective",
      time: 255,
      label: "04:15",
      text: "距离第一条小龙刷新还有 45 秒，先推完当前兵线回城补状态，提前落位抢占河道视野。",
    },
    cs: {
      category: "cs-pace",
      time: 600,
      label: "10:00",
      text: "10 分钟补刀 74，每分钟 7.4 刀，发育节奏非常稳，回城补出核心小件即可接小龙团。",
    },
    death: {
      category: "death-review",
      time: 815,
      label: "13:35",
      text: "稳住心态，身上已有 1450 金币，复活立刻补出装备并带一颗真眼控河道入口。",
    },
  };
  const item = map[scenario];
  return {
    id: `demo-${Date.now()}`,
    category: item.category,
    priority: scenario === "objective" ? "high" : "normal",
    gameTimeSeconds: item.time,
    timeLabel: item.label,
    text: item.text,
    source: "rule",
    createdAt: Date.now(),
  };
}

/** 在非 Tauri 预览环境下基于单局与时间线构造确定性复盘摘要 */
export function extractFallbackDigest(request: AnalyzeMatchRequest): MatchReviewDigest {
  const game = request.game;
  const participants = Array.isArray(game.participants) ? game.participants.map(asObj) : [];
  const focusKey = (request.focusPuuid ?? "").trim().toLowerCase();
  const focus = participants.find((p) => String(p.puuid ?? "").trim().toLowerCase() === focusKey) ?? participants[0] ?? {};
  const stats = asObj(focus.stats);
  const rawDuration = num(game.gameDuration);
  const durationSeconds = rawDuration > 100_000 ? Math.floor(rawDuration / 1000) : Math.max(60, Math.floor(rawDuration));
  const durationMin = Math.max(1, durationSeconds / 60);
  const teamId = num(focus.teamId) || 100;
  const kills = num(stats.kills ?? focus.kills);
  const deaths = num(stats.deaths ?? focus.deaths);
  const assists = num(stats.assists ?? focus.assists);
  const cs = num(stats.totalMinionsKilled ?? focus.totalMinionsKilled) + num(stats.neutralMinionsKilled ?? focus.neutralMinionsKilled);
  const gold = num(stats.goldEarned ?? focus.goldEarned);
  const damage = num(stats.totalDamageDealtToChampions ?? focus.totalDamageDealtToChampions);
  const taken = num(stats.totalDamageTaken ?? focus.totalDamageTaken);
  const vision = num(stats.visionScore ?? focus.visionScore);
  const teamKills = participants.filter((p) => num(p.teamId) === teamId).reduce((acc, p) => acc + num(asObj(p.stats).kills ?? p.kills), 0);
  const enemyKills = participants.filter((p) => num(p.teamId) !== teamId).reduce((acc, p) => acc + num(asObj(p.stats).kills ?? p.kills), 0);
  const teamDmg = participants.filter((p) => num(p.teamId) === teamId).reduce((acc, p) => acc + num(asObj(p.stats).totalDamageDealtToChampions ?? p.totalDamageDealtToChampions), 0);
  const champId = num(focus.championId);
  const championName = request.championNames?.[champId] || String(focus.championName ?? `英雄#${champId || 0}`);
  const win = Boolean(stats.win ?? focus.win);
  const kda = Math.round(((kills + assists) / Math.max(1, deaths)) * 10) / 10;
  const kp = teamKills > 0 ? Math.min(100, Math.round(((kills + assists) * 1000) / teamKills) / 10) : 0;
  const csPerMin = Math.round((cs / durationMin) * 10) / 10;
  const frames = Array.isArray(asObj(request.timeline).frames) ? (asObj(request.timeline).frames as unknown[]).map(asObj) : [];
  const focusPid = num(focus.participantId) || 1;
  const deathLedger: DeathEventDigest[] = [];
  for (const frame of frames) {
    const events = Array.isArray(frame.events) ? frame.events.map(asObj) : [];
    for (const ev of events) {
      if (ev.type === "CHAMPION_KILL" && num(ev.victimId) === focusPid) {
        const ts = num(ev.timestamp);
        const assisters = Array.isArray(ev.assistingParticipantIds) ? ev.assistingParticipantIds.length : 0;
        deathLedger.push({
          timestampMs: ts,
          timeLabel: fmtTime(ts / 1000),
          zone: "关键对拼区",
          killerChampionId: null,
          killerChampionName: "敌方英雄",
          assistersCount: assisters,
          isolated: assisters >= 2,
          objectiveLostAfter: null,
        });
      }
    }
  }

  return {
    gameId: request.gameId,
    gameMode: String(game.gameMode ?? "CLASSIC"),
    queueId: num(game.queueId),
    durationSeconds,
    durationLabel: fmtTime(durationSeconds),
    timelineAvailable: frames.length > 0,
    focusPlayer: {
      puuid: String(focus.puuid ?? ""),
      participantId: focusPid,
      riotId: String(focus.riotIdGameName ?? focus.summonerName ?? "本局焦点玩家"),
      championId: champId,
      championName,
      teamId,
      position: String(focus.teamPosition ?? "UNKNOWN").toUpperCase(),
      win,
      kills,
      deaths,
      assists,
      kda,
      killParticipationPct: kp,
      cs,
      csPerMin,
      goldEarned: gold,
      goldPerMin: Math.round((gold / durationMin) * 10) / 10,
      damageToChampions: damage,
      damagePerMin: Math.round((damage / durationMin) * 10) / 10,
      damageSharePct: teamDmg > 0 ? Math.round((damage * 1000) / teamDmg) / 10 : 0,
      damageTaken: taken,
      damageTakenSharePct: 0,
      visionScore: vision,
      visionPerMin: Math.round((vision / durationMin) * 10) / 10,
      wardsPlaced: num(stats.wardsPlaced ?? focus.wardsPlaced),
      wardsKilled: num(stats.wardsKilled ?? focus.wardsKilled),
      turretDamage: num(stats.damageDealtToTurrets ?? focus.damageDealtToTurrets),
      objectiveDamage: num(stats.damageDealtToObjectives ?? focus.damageDealtToObjectives),
    },
    teamKills,
    enemyKills,
    laneCheckpoints: [],
    deathLedger,
    objectives: {
      allyDragons: 0,
      enemyDragons: 0,
      allyGrubs: 0,
      enemyGrubs: 0,
      allyHeralds: 0,
      enemyHeralds: 0,
      allyBarons: 0,
      enemyBarons: 0,
      allyPlates: 0,
      enemyPlates: 0,
    },
    summaryHeadline: `${championName} ${win ? "胜利" : "惜败"} · KDA ${kda} · 参团 ${kp}% · 补刀 ${csPerMin}/分`,
    highlights: [`本局打出 ${damage} 伤害，参团率 ${kp}%，分均经济 ${Math.round(gold / durationMin)}。`],
    improvementPoints: [
      {
        severity: deaths >= 6 ? "high" : "low",
        timeLabel: deathLedger[0]?.timeLabel ?? null,
        title: deaths >= 6 ? `阵亡次数偏高（${deaths} 次）` : "重点巩固资源团前的兵线与视野站位",
        detail: `本局战绩 ${kills}/${deaths}/${assists}，补刀 ${cs}（${csPerMin}/分），视野得分 ${vision}。`,
        actionItem: "小龙/大龙刷新前 45 秒先推完兵线并补真眼，避免无视野单独探草。",
      },
    ],
    nextGameChecklist: ["小龙/大龙刷新前 45 秒提前落位布控河道视野", "回城顺手补买真眼，保持稳定边线补刀节奏"],
  };
}

/** 构造非 Tauri 预览环境下的单局复盘分析响应 */
export function buildFallbackAnalyzeResponse(
  request: AnalyzeMatchRequest,
  config: AiCoachPublicConfig,
): AnalyzeMatchResponse {
  const digest = extractFallbackDigest(request);
  if (request.useLlm && !config.hasApiKey && config.providerPreset !== "ollama") {
    return {
      digest,
      llmReport: null,
      llmError: "尚未在「工具 → AI 复盘与实时语音教练」中配置模型 API Key。",
      fromCache: false,
    };
  }
  return {
    digest,
    llmReport: request.useLlm
      ? {
          headline: digest.summaryHeadline,
          strengths: digest.highlights,
          keyMistakes: digest.improvementPoints.map((p) => ({
            timeLabel: p.timeLabel ?? "全局",
            issue: p.title,
            fix: p.actionItem,
          })),
          nextGameChecklist: digest.nextGameChecklist,
          rawMarkdown: "",
          model: config.model,
          providerPreset: config.providerPreset,
          generatedAt: Date.now(),
          latencyMs: 180,
        }
      : null,
    llmError: null,
    fromCache: false,
  };
}
