import type { LeagueSnapshot, MatchDetail, RecentMatch } from "@leaguerift/game-bridge";
import { championName, damageNumber, durationLabel, kdaRatio, queueName } from "../../../game-data";
import { buildJungleStyleSummary } from "../JunglePathingCard";
import { percentageValue, shouldShowCreepScoreContext } from "../matchDisplayRules";
import { type buildOverview, shortDate } from "./filtersAndSelectors";

// 战绩摘要海报 Canvas 绘制与 PNG 导出工具。
export type MatchSummaryExportOptions = {
  matches: RecentMatch[];
  overview: ReturnType<typeof buildOverview>;
  account?: LeagueSnapshot["account"];
  championNames?: ReadonlyMap<number, string>;
  jungleDetails?: MatchDetail[];
  count: number;
};

export const summaryCanvasFont = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", Arial, sans-serif';

export function canvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let fitted = text;
  while (fitted.length > 1 && ctx.measureText(`${fitted.slice(0, -1)}...`).width > maxWidth) {
    fitted = fitted.slice(0, -1);
  }
  return `${fitted.slice(0, -1)}...`;
}

export function fillRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
  ctx.fill();
}

export function drawFittedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number) {
  ctx.fillText(canvasText(ctx, text, maxWidth), x, y);
}

export function drawSummaryMetric(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
) {
  ctx.fillStyle = "rgba(255,255,255,.08)";
  fillRoundRect(ctx, x, y, width, 76, 16);
  ctx.fillStyle = "#91a4b8";
  ctx.font = `700 17px ${summaryCanvasFont}`;
  ctx.fillText(label, x + 18, y + 27);
  ctx.fillStyle = "#ffffff";
  ctx.font = `900 30px ${summaryCanvasFont}`;
  drawFittedText(ctx, value, x + 18, y + 60, width - 36);
}

export function drawSummaryPosterCanvas({
  matches,
  overview,
  account,
  championNames,
  jungleDetails = [],
  count,
}: MatchSummaryExportOptions): HTMLCanvasElement {
  const exportMatches = matches.slice(0, count);
  const topChampions = overview.champions.slice(0, 5);
  const jungleStyle = buildJungleStyleSummary({
    matches: exportMatches,
    details: jungleDetails,
    puuid: account?.puuid,
  });
  const width = 1200;
  const rowHeight = 78;
  const championHeight = topChampions.length ? 70 : 0;
  const jungleHeight = jungleStyle ? 90 : 0;
  const height = Math.max(650, 314 + championHeight + jungleHeight + Math.max(exportMatches.length, 1) * rowHeight);
  const scale = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.scale(scale, scale);

  const base = ctx.createLinearGradient(0, 0, width, height);
  base.addColorStop(0, "#122235");
  base.addColorStop(.58, "#07121d");
  base.addColorStop(1, "#080d14");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(980, 60, 20, 980, 60, 520);
  glow.addColorStop(0, "rgba(119,185,232,.36)");
  glow.addColorStop(.48, "rgba(119,185,232,.12)");
  glow.addColorStop(1, "rgba(119,185,232,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const riotId = account?.gameName
    ? `${account.gameName}${account.tagLine ? ` #${account.tagLine}` : ""}`
    : "当前玩家";
  const generatedAt = new Date().toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

  ctx.fillStyle = "#8fb4d7";
  ctx.font = `800 20px ${summaryCanvasFont}`;
  ctx.fillText("LeagueRift 战绩摘要", 48, 62);
  ctx.fillStyle = "#f7fbff";
  ctx.font = `900 46px ${summaryCanvasFont}`;
  drawFittedText(ctx, riotId, 48, 118, 730);
  ctx.fillStyle = "#9aaabd";
  ctx.font = `700 18px ${summaryCanvasFont}`;
  ctx.fillText(`${account?.region ?? "本地账号"} · 最近 ${exportMatches.length} 场 · ${generatedAt}`, 48, 150);

  const record = `${overview.wins}-${overview.losses}`;
  const metrics = [
    ["战绩", record],
    ["胜率", `${overview.winRate}%`],
    ["平均 KDA", overview.averageKda],
    ["参团率", `${overview.participation}%`],
    ...(overview.showCreepScore ? [["补刀/分", overview.csPerMinute]] : []),
  ] as Array<[string, string]>;
  const cardWidth = 206;
  metrics.forEach(([label, value], index) => {
    drawSummaryMetric(ctx, 48 + index * (cardWidth + 12), 184, cardWidth, label, value);
  });

  let rowTop = 288;
  if (topChampions.length) {
    topChampions.forEach(([championId, stats], index) => {
      const x = 48 + index * 214;
      const winRate = Math.round(stats.wins / Math.max(1, stats.games) * 100);
      ctx.fillStyle = "rgba(255,255,255,.075)";
      fillRoundRect(ctx, x, rowTop, 202, 48, 24);
      ctx.fillStyle = "rgba(119,185,232,.22)";
      fillRoundRect(ctx, x + 8, rowTop + 8, 32, 32, 10);
      ctx.fillStyle = "#e9f5ff";
      ctx.font = `900 16px ${summaryCanvasFont}`;
      ctx.fillText(championName(championId, championNames).slice(0, 1), x + 19, rowTop + 30);
      ctx.fillStyle = "#f2f7ff";
      ctx.font = `800 16px ${summaryCanvasFont}`;
      drawFittedText(ctx, championName(championId, championNames), x + 50, rowTop + 23, 98);
      ctx.fillStyle = "#9fadb9";
      ctx.font = `700 13px ${summaryCanvasFont}`;
      ctx.fillText(`${stats.games} 场 ${winRate}%`, x + 50, rowTop + 40);
    });
    rowTop += championHeight;
  }

  if (jungleStyle) {
    ctx.fillStyle = "rgba(18, 96, 76, .72)";
    fillRoundRect(ctx, 48, rowTop, width - 96, 70, 18);
    ctx.fillStyle = "rgba(75, 225, 169, .16)";
    fillRoundRect(ctx, 64, rowTop + 14, 128, 42, 21);
    ctx.fillStyle = "#8ff7c5";
    ctx.font = `900 18px ${summaryCanvasFont}`;
    ctx.fillText(`${jungleStyle.title}`, 82, rowTop + 40);
    ctx.fillStyle = "#eafff5";
    ctx.font = `900 18px ${summaryCanvasFont}`;
    drawFittedText(ctx, jungleStyle.mapText, 214, rowTop + 28, 450);
    ctx.fillStyle = "#a8d7c5";
    ctx.font = `700 14px ${summaryCanvasFont}`;
    drawFittedText(ctx, jungleStyle.earlyText, 214, rowTop + 51, 450);
    ctx.fillStyle = "#e9fff6";
    ctx.font = `800 15px ${summaryCanvasFont}`;
    ctx.textAlign = "right";
    drawFittedText(ctx, jungleStyle.objectiveText, width - 76, rowTop + 30, 360);
    ctx.fillStyle = "#9fcdbb";
    ctx.font = `700 13px ${summaryCanvasFont}`;
    drawFittedText(ctx, `${jungleStyle.sampleCount} 场样本 · ${jungleStyle.firstClearText}`, width - 76, rowTop + 52, 360);
    ctx.textAlign = "left";
    rowTop += jungleHeight;
  }

  if (!exportMatches.length) {
    ctx.fillStyle = "rgba(255,255,255,.07)";
    fillRoundRect(ctx, 48, rowTop, width - 96, 86, 18);
    ctx.fillStyle = "#c3d0dc";
    ctx.font = `800 24px ${summaryCanvasFont}`;
    ctx.fillText("当前筛选没有可导出的战绩", 82, rowTop + 52);
    return canvas;
  }

  exportMatches.forEach((match, index) => {
    const y = rowTop + index * rowHeight;
    const isWin = match.win;
    const rowGradient = ctx.createLinearGradient(48, y, width - 48, y);
    rowGradient.addColorStop(0, isWin ? "rgba(31,72,91,.94)" : "rgba(86,39,48,.94)");
    rowGradient.addColorStop(1, "rgba(23,31,42,.88)");
    ctx.fillStyle = rowGradient;
    fillRoundRect(ctx, 48, y, width - 96, 64, 14);

    ctx.fillStyle = isWin ? "#91ceff" : "#ff9aa3";
    ctx.font = `900 20px ${summaryCanvasFont}`;
    ctx.fillText(isWin ? "胜利" : "失败", 76, y + 40);

    const name = championName(match.championId, championNames);
    ctx.fillStyle = isWin ? "rgba(119,185,232,.24)" : "rgba(255,154,163,.20)";
    fillRoundRect(ctx, 134, y + 10, 44, 44, 12);
    ctx.fillStyle = "#f5faff";
    ctx.font = `900 20px ${summaryCanvasFont}`;
    ctx.fillText(name.slice(0, 1), 148, y + 39);

    ctx.fillStyle = "#f4f8ff";
    ctx.font = `900 20px ${summaryCanvasFont}`;
    drawFittedText(ctx, name, 196, y + 28, 210);
    ctx.fillStyle = "#aab8c6";
    ctx.font = `700 14px ${summaryCanvasFont}`;
    drawFittedText(
      ctx,
      `${queueName(match)} · ${durationLabel(match.durationSeconds)} · ${shortDate(match.startedAt)}`,
      196,
      y + 50,
      370,
    );

    ctx.fillStyle = "#f7fbff";
    ctx.font = `900 21px ${summaryCanvasFont}`;
    ctx.textAlign = "right";
    ctx.fillText(`${match.kills} / ${match.deaths} / ${match.assists}`, 750, y + 30);
    ctx.fillStyle = "#a8b6c4";
    ctx.font = `700 14px ${summaryCanvasFont}`;
    ctx.fillText(`${kdaRatio(match)} KDA`, 750, y + 51);

    const showMatchCreepScore = shouldShowCreepScoreContext(match);
    const rowMetrics = [
      `参团 ${percentageValue(match.killParticipation)}%`,
      `伤害 ${damageNumber(match.damageToChampions)}`,
      ...(showMatchCreepScore
        ? [`CS ${(match.creepScore / Math.max(1, match.durationSeconds / 60)).toFixed(1)}/分`]
        : []),
    ];
    const metricXs = showMatchCreepScore ? [895, 1044, 1148] : [930, 1110];
    ctx.fillStyle = "#d7e1ed";
    ctx.font = `800 15px ${summaryCanvasFont}`;
    rowMetrics.forEach((metric, metricIndex) => {
      ctx.fillText(metric, metricXs[metricIndex], y + 24);
    });
    ctx.textAlign = "left";
  });

  ctx.fillStyle = "rgba(255,255,255,.42)";
  ctx.font = `700 13px ${summaryCanvasFont}`;
  ctx.fillText("Generated by LeagueRift", 48, height - 26);
  return canvas;
}

export function exportSummaryPosterPng(options: MatchSummaryExportOptions) {
  const canvas = drawSummaryPosterCanvas(options);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const riotId = options.account?.gameName
      ? `${options.account.gameName}-${options.account.tagLine ?? ""}`
      : "player";
    const safeName = riotId.replace(/[\\/:*?"<>|#\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `LeagueRift-summary-${safeName || "player"}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, "image/png");
}
