import { useCallback, useEffect, useMemo, useState } from "react";
import type { MatchCoreDetail, MatchDetail } from "@leaguerift/game-bridge";
import {
  analyzeMatchWithCoach,
  type AiReviewReport,
  type MatchReviewDigest,
} from "./aiCoachApi";
import { speakCoachText } from "./aiCoachVoice";
import "./MatchAiReviewTab.css";

function championMapToRecord(map?: ReadonlyMap<number, string>): Record<number, string> | undefined {
  if (!map || map.size === 0) return undefined;
  const out: Record<number, string> = {};
  for (const [id, name] of map.entries()) {
    out[id] = name;
  }
  return out;
}

export function MatchAiReviewTab({
  core,
  timelineDetail,
  timelineLoading,
  focusPuuid,
  championNames,
}: {
  core: MatchCoreDetail;
  timelineDetail?: MatchDetail;
  timelineLoading: boolean;
  focusPuuid?: string;
  championNames?: ReadonlyMap<number, string>;
}) {
  const [digest, setDigest] = useState<MatchReviewDigest | null>(null);
  const [llmReport, setLlmReport] = useState<AiReviewReport | null>(null);
  const [digestError, setDigestError] = useState<string | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [loadingDigest, setLoadingDigest] = useState(false);
  const [loadingLlm, setLoadingLlm] = useState(false);
  const [fromCache, setFromCache] = useState(false);

  const championRecord = useMemo(() => championMapToRecord(championNames), [championNames]);
  const timelinePayload = useMemo(
    () => (timelineDetail?.timeline && typeof timelineDetail.timeline === "object" ? (timelineDetail.timeline as Record<string, unknown>) : null),
    [timelineDetail],
  );

  useEffect(() => {
    let active = true;
    setLoadingDigest(true);
    setDigestError(null);
    void analyzeMatchWithCoach({
      gameId: String(core.gameId),
      game: core.game as Record<string, unknown>,
      timeline: timelinePayload,
      focusPuuid,
      championNames: championRecord,
      useLlm: false,
    })
      .then((res) => {
        if (!active) return;
        setDigest(res.digest);
      })
      .catch((error) => {
        if (!active) return;
        setDigestError(error instanceof Error ? error.message : "生成确定性复盘摘要失败");
      })
      .finally(() => {
        if (active) setLoadingDigest(false);
      });
    return () => {
      active = false;
    };
  }, [core.gameId, core.game, timelinePayload, focusPuuid, championRecord]);

  const handleRunLlm = useCallback(
    async (forceRefresh: boolean) => {
      setLoadingLlm(true);
      setLlmError(null);
      try {
        const res = await analyzeMatchWithCoach({
          gameId: String(core.gameId),
          game: core.game as Record<string, unknown>,
          timeline: timelinePayload,
          focusPuuid,
          championNames: championRecord,
          useLlm: true,
          forceRefresh,
        });
        setDigest(res.digest);
        setLlmReport(res.llmReport);
        setLlmError(res.llmError);
        setFromCache(res.fromCache);
      } catch (error) {
        setLlmError(error instanceof Error ? error.message : "调用 AI 教练失败");
      } finally {
        setLoadingLlm(false);
      }
    },
    [core.gameId, core.game, timelinePayload, focusPuuid, championRecord],
  );

  const handleSpeakSummary = () => {
    if (!digest) return;
    const summary = llmReport
      ? `${llmReport.headline}。重点改进：${llmReport.keyMistakes[0]?.issue ?? ""}。${llmReport.nextGameChecklist[0] ?? ""}`
      : `${digest.summaryHeadline}。${digest.improvementPoints[0]?.title ?? ""}。${digest.improvementPoints[0]?.actionItem ?? ""}`;
    speakCoachText(summary, { enabled: true, rate: 1.05, volume: 0.9 });
  };

  if (loadingDigest && !digest) {
    return <div className="empty-state">正在提取对局特征与时间线关键节点...</div>;
  }

  if (digestError && !digest) {
    return <div className="empty-state league-error-state"><strong>复盘提取失败</strong><span>{digestError}</span></div>;
  }

  if (!digest) return null;

  const p = digest.focusPlayer;

  return (
    <div className="match-ai-review">
      <div className="match-ai-review-head">
        <div>
          <h3 className="match-ai-review-title">{digest.summaryHeadline}</h3>
          <div className="match-ai-review-sub">
            焦点玩家：{p.riotId} · 时长 {digest.durationLabel} ·{" "}
            {digest.timelineAvailable
              ? "已结合真实时间线帧提取对位与死亡账本"
              : timelineLoading
                ? "正在后台补齐时间线以细化 10/14 分钟对位与死亡节点..."
                : "仅基于结算核心数据提取（时间线暂不可用）"}
          </div>
        </div>
        <div className="match-ai-review-actions">
          <button
            type="button"
            className="match-ai-review-btn match-ai-review-btn-primary"
            disabled={loadingLlm}
            onClick={() => void handleRunLlm(false)}
          >
            {loadingLlm ? "AI 教练分析中..." : llmReport ? "刷新 AI 点评" : "生成 AI 深度点评"}
          </button>
          {llmReport && (
            <button
              type="button"
              className="match-ai-review-btn"
              disabled={loadingLlm}
              onClick={() => void handleRunLlm(true)}
            >
              强制重新生成
            </button>
          )}
          <button type="button" className="match-ai-review-btn" onClick={handleSpeakSummary}>
            语音朗读总结
          </button>
        </div>
      </div>

      {llmError && <div className="match-ai-review-error">{llmError}</div>}

      <div className="match-ai-review-metrics">
        <div className="match-ai-review-metric">
          <span>战绩 / KDA</span>
          <strong>
            {p.kills}/{p.deaths}/{p.assists} ({p.kda})
          </strong>
        </div>
        <div className="match-ai-review-metric">
          <span>参团率</span>
          <strong>{p.killParticipationPct}%</strong>
        </div>
        <div className="match-ai-review-metric">
          <span>补刀 / 分均</span>
          <strong>
            {p.cs} ({p.csPerMin}/m)
          </strong>
        </div>
        <div className="match-ai-review-metric">
          <span>伤害占比 / DPM</span>
          <strong>
            {p.damageSharePct}% ({Math.round(p.damagePerMin)})
          </strong>
        </div>
        <div className="match-ai-review-metric">
          <span>视野分 (插/排)</span>
          <strong>
            {p.visionScore} ({p.wardsPlaced}/{p.wardsKilled})
          </strong>
        </div>
        <div className="match-ai-review-metric">
          <span>中立资源 (龙/巢虫/大龙)</span>
          <strong>
            {digest.objectives.allyDragons}:{digest.objectives.enemyDragons} / {digest.objectives.allyGrubs}:{digest.objectives.enemyGrubs} / {digest.objectives.allyBarons}:{digest.objectives.enemyBarons}
          </strong>
        </div>
      </div>

      {llmReport && (
        <section className="match-ai-review-section match-ai-review-llm-box" aria-label="AI 教练深度复盘">
          <h4>
            AI 教练点评 · {llmReport.headline}（{llmReport.model} · {fromCache ? "命中本地缓存" : `${llmReport.latencyMs}ms`}）
          </h4>
          {llmReport.strengths.length > 0 && (
            <ul className="match-ai-review-list">
              {llmReport.strengths.map((item, idx) => (
                <li className="match-ai-review-point" key={`llm-str-${idx}`}>
                  <span>✅ {item}</span>
                </li>
              ))}
            </ul>
          )}
          {llmReport.keyMistakes.length > 0 && (
            <ul className="match-ai-review-list">
              {llmReport.keyMistakes.map((mistake, idx) => (
                <li className="match-ai-review-point match-ai-review-point-high" key={`llm-err-${idx}`}>
                  <div className="match-ai-review-point-head">
                    <span className="match-ai-review-time">{mistake.timeLabel}</span>
                    <span>{mistake.issue}</span>
                  </div>
                  {mistake.fix && <span className="match-ai-review-action">改法：{mistake.fix}</span>}
                </li>
              ))}
            </ul>
          )}
          {llmReport.nextGameChecklist.length > 0 && (
            <ul className="match-ai-review-list">
              {llmReport.nextGameChecklist.map((item, idx) => (
                <li className="match-ai-review-point" key={`llm-chk-${idx}`}>
                  <span>🎯 下局执行：{item}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {digest.laneCheckpoints.length > 0 && (
        <section className="match-ai-review-section">
          <h4>对线期时间节点对比（10 / 14 分钟）</h4>
          <div className="match-ai-review-metrics">
            {digest.laneCheckpoints.map((cp) => (
              <div className="match-ai-review-metric" key={cp.minute}>
                <span>
                  {cp.minute} 分钟 vs {cp.opponentChampionName ?? "对位"}
                </span>
                <strong>
                  补刀 {cp.cs} ({cp.csDiff !== null ? `${cp.csDiff >= 0 ? "+" : ""}${cp.csDiff}` : "--"}) · 经济 {cp.gold} ({cp.goldDiff !== null ? `${cp.goldDiff >= 0 ? "+" : ""}${cp.goldDiff}` : "--"})
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="match-ai-review-section">
        <h4>确定性复盘诊断（零幻觉 · 本地规则提取）</h4>
        <ul className="match-ai-review-list">
          {digest.highlights.map((item, idx) => (
            <li className="match-ai-review-point" key={`hl-${idx}`}>
              <span>⭐ {item}</span>
            </li>
          ))}
          {digest.improvementPoints.map((point, idx) => (
            <li
              className={`match-ai-review-point match-ai-review-point-${point.severity}`}
              key={`pt-${idx}`}
            >
              <div className="match-ai-review-point-head">
                {point.timeLabel && <span className="match-ai-review-time">{point.timeLabel}</span>}
                <span>{point.title}</span>
              </div>
              <span>{point.detail}</span>
              <span className="match-ai-review-action">下局动作：{point.actionItem}</span>
            </li>
          ))}
        </ul>
      </section>

      {digest.deathLedger.length > 0 && (
        <section className="match-ai-review-section">
          <h4>死亡账本与资源关联（共 {digest.deathLedger.length} 次）</h4>
          <div className="match-ai-review-deaths">
            {digest.deathLedger.map((death, idx) => (
              <div className="match-ai-review-death-row" key={`${death.timestampMs}-${idx}`}>
                <span>
                  <span className="match-ai-review-time">{death.timeLabel}</span> {death.zone} · 被{" "}
                  <strong>{death.killerChampionName}</strong> 击杀（{death.assistersCount + 1} 人参与
                  {death.isolated ? " · 多人包夹" : ""}）
                </span>
                {death.objectiveLostAfter && (
                  <span className="match-ai-review-loss-tag">随后 {death.objectiveLostAfter}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
