import { ChampionAssetImage } from "../game-data/LolAssetImage";
import type { RecentMatch } from "@leaguerift/game-bridge";
import type { CSSProperties } from "react";
import { championName, kdaRatio, positionIcon, positionName } from "../../game-data";
import "./MatchOverviewSummary.css";

type MatchOverviewSummaryProps = {
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  selectedChampionId?: number;
  onSelectChampion: (championId: number) => void;
};

type ChampionSummary = {
  championId: number;
  games: number;
  wins: number;
};

type RoleSummary = {
  key: string;
  games: number;
  wins: number;
};

type SideSummary = {
  games: number;
  wins: number;
};

export function MatchOverviewSummary({
  matches,
  championNames,
  selectedChampionId,
  onSelectChampion,
}: MatchOverviewSummaryProps) {
  const recentMatches = matches.slice(0, 15);
  const wins = recentMatches.filter((match) => match.win).length;
  const losses = recentMatches.length - wins;
  const winRate = recentMatches.length ? Math.round((wins / recentMatches.length) * 100) : 0;
  const averageKda = recentMatches.length
    ? average(recentMatches.map((match) => Number(kdaRatio(match)))).toFixed(2)
    : "0.00";
  const rating = buildRating(winRate, Number(averageKda));
  const champions = summarizeChampions(recentMatches);
  const role = summarizeRoles(recentMatches)[0];
  const roleName = role ? positionName(role.key) || "补位" : undefined;
  const roleIcon = role ? positionIcon(role.key) : undefined;
  const sides = summarizeSides(recentMatches);
  const dominantSide = sides.red.games === sides.blue.games
    ? "红蓝方"
    : sides.red.games > sides.blue.games ? "红色方" : "蓝色方";

  return <section className="match-reference-overview-card" aria-label="战绩总览">
    <header className="match-reference-overview-header">
      <h3>总览</h3>
      <span>最近 {recentMatches.length || 15} 场</span>
    </header>

    {!recentMatches.length
      ? <div className="match-reference-overview-empty">暂无近期战绩</div>
      : <>
        <div className="match-reference-overview-lead">
          <div
            className="match-reference-overview-ring"
            style={{ "--overview-win-rate": `${winRate}%` } as CSSProperties}
            aria-label={`胜率 ${winRate}%`}
          >
            <div>
              <strong>{winRate}%</strong>
              <span>胜率</span>
            </div>
          </div>
          <dl className="match-reference-overview-metrics">
            <div><dt>胜负</dt><dd>{wins}胜 / {losses}负</dd></div>
            <div><dt>场均 KDA</dt><dd>{averageKda}</dd></div>
            <div><dt>评价 <span className="match-reference-overview-help" title="评价按近期胜率与场均 KDA 计算，仅用于页面内的近期表现参考">?</span></dt><dd><b>{rating.grade}</b> · {rating.score}分</dd></div>
          </dl>
        </div>

        <div className="match-reference-overview-section match-reference-overview-champions">
          <span className="match-reference-overview-label">常用英雄</span>
          <div className="match-reference-overview-champion-list">
            {champions.slice(0, 3).map((champion) => <button
              key={champion.championId}
              type="button"
              className={selectedChampionId === champion.championId ? "active" : undefined}
              onClick={() => onSelectChampion(champion.championId)}
              title={`${championName(champion.championId, championNames)} · ${champion.games} 场 · ${Math.round(champion.wins / champion.games * 100)}% 胜率`}
              aria-label={`${championName(champion.championId, championNames)}，${champion.games} 场`}
            >
              <ChampionAssetImage id={champion.championId} alt="" loading="lazy" decoding="async" />
            </button>)}
          </div>
        </div>

        <div className="match-reference-overview-section match-reference-overview-role">
          <span className="match-reference-overview-label">常路</span>
          {role
            ? <span className="match-reference-overview-role-pill" title={`${roleName} · ${role.games}场 · ${Math.round(role.wins / role.games * 100)}%胜率`}>
                {roleIcon && <img src={roleIcon} alt="" loading="lazy" decoding="async"/>}
                {roleName} · {role.games}场 · {Math.round(role.wins / role.games * 100)}%胜率
              </span>
            : <span className="match-reference-overview-muted">暂无分路数据</span>}
        </div>

        <div className="match-reference-overview-section match-reference-overview-side">
          <div className="match-reference-overview-side-heading">
            <span className="match-reference-overview-label">红蓝方</span>
            <span>最近更多在{dominantSide}</span>
          </div>
          <div className="match-reference-overview-side-list">
            <SidePill label="蓝色方" summary={sides.blue} tone="blue" />
            <SidePill label="红色方" summary={sides.red} tone="red" />
          </div>
        </div>
      </>}
  </section>;
}

function SidePill({ label, summary, tone }: { label: string; summary: SideSummary; tone: "blue" | "red" }) {
  if (!summary.games) return <span className={`match-reference-overview-side-pill ${tone} empty`}>{label} 暂无样本</span>;
  return <span className={`match-reference-overview-side-pill ${tone}`}>
    {label} {summary.games}次 · {Math.round(summary.wins / summary.games * 100)}%胜率
    <i aria-hidden="true" />
  </span>;
}

function summarizeChampions(matches: RecentMatch[]): ChampionSummary[] {
  const grouped = new Map<number, ChampionSummary>();
  for (const match of matches) {
    const current = grouped.get(match.championId) ?? { championId: match.championId, games: 0, wins: 0 };
    current.games += 1;
    current.wins += Number(match.win);
    grouped.set(match.championId, current);
  }
  return [...grouped.values()].sort((left, right) => right.games - left.games || right.wins - left.wins);
}

function summarizeRoles(matches: RecentMatch[]): RoleSummary[] {
  const grouped = new Map<string, RoleSummary>();
  for (const match of matches) {
    const key = normalizePosition(match.teamPosition);
    if (!key || key === "NONE" || key === "FILL") continue;
    const current = grouped.get(key) ?? { key, games: 0, wins: 0 };
    current.games += 1;
    current.wins += Number(match.win);
    grouped.set(key, current);
  }
  return [...grouped.values()].sort((left, right) => right.games - left.games || right.wins - left.wins);
}

function summarizeSides(matches: RecentMatch[]): { blue: SideSummary; red: SideSummary } {
  const result = { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } };
  for (const match of matches) {
    const side = matchSide(match);
    if (!side) continue;
    result[side].games += 1;
    result[side].wins += Number(match.win);
  }
  return result;
}

function matchSide(match: RecentMatch): "blue" | "red" | undefined {
  const identifiers = [
    match.teamIdentifier,
    ...match.allyRoster.flatMap((player) => [player.teamIdentifier, player.teamId?.toString()]),
  ].filter(Boolean).map((value) => value!.toLowerCase());
  if (identifiers.some((value) => value.includes("blue") || value.includes("100"))) return "blue";
  if (identifiers.some((value) => value.includes("red") || value.includes("200"))) return "red";
  return undefined;
}

function normalizePosition(value: string): string {
  switch (value.toUpperCase()) {
    case "MID": return "MIDDLE";
    case "BOT":
    case "DUO_CARRY": return "BOTTOM";
    case "SUPPORT":
    case "DUO_SUPPORT": return "UTILITY";
    default: return value.toUpperCase();
  }
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function buildRating(winRate: number, averageKda: number): { grade: string; score: number } {
  const score = Math.max(0, Math.min(100, Math.round(winRate * 0.3 + Math.min(averageKda / 5, 1) * 70 + 1)));
  const grade = score >= 90 ? "S+" : score >= 80 ? "S" : score >= 70 ? "A" : score >= 60 ? "B" : score >= 50 ? "C" : "D";
  return { grade, score };
}
