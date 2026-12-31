import { useEffect, useState } from "react";
import {
  formatKingRankCode,
  getAchievementTierMeta,
  type AchievementLeaderboardEntry,
} from "@leaguerift/domain/achievements";
import { fetchAchievementLeaderboard } from "../api/achievementsCloudApi";
import { RiftFoilGem } from "./RiftFoilGem";
import "./KingLeaderboardPanel.css";

export interface KingLeaderboardPanelProps {
  currentUserId?: string;
  initialEntries?: AchievementLeaderboardEntry[];
}

/**
 * 全服成就荣耀榜 & 王阶前 100 唯一编号榜（#001 ~ #100）。
 * 仅 Pro 云端模式下展示，支持一键切换「全服榜 / 仅看王阶前 100」。
 */
export function KingLeaderboardPanel({
  currentUserId,
  initialEntries,
}: KingLeaderboardPanelProps) {
  const [onlyKing, setOnlyKing] = useState(false);
  const [entries, setEntries] = useState<AchievementLeaderboardEntry[]>(initialEntries ?? []);
  const [loading, setLoading] = useState(!initialEntries);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialEntries) {
      setEntries(onlyKing ? initialEntries.filter((item) => item.tier === "king") : initialEntries);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void fetchAchievementLeaderboard({ limit: 100, onlyKing, signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) {
          setEntries(rows);
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "加载荣耀榜失败");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [initialEntries, onlyKing]);

  return (
    <section className="lr-king-board" aria-label="全服成就与王阶前一百荣耀榜">
      <header className="lr-king-board__head">
        <div>
          <h2>裂谷荣耀榜 · 王阶前 100 专属编号</h2>
          <p>登顶王阶（10,000+ 点数）且位列全服前 100 名将获颁唯一编号（#001 ~ #100），同步亮在好友、语音、Solo 与赛事席位。</p>
        </div>
        <div className="lr-king-board__tabs">
          <button
            type="button"
            className={!onlyKing ? "is-active" : ""}
            onClick={() => setOnlyKing(false)}
          >
            全服总榜
          </button>
          <button
            type="button"
            className={onlyKing ? "is-active" : ""}
            onClick={() => setOnlyKing(true)}
          >
            王阶前 100
          </button>
        </div>
      </header>

      {loading ? (
        <div className="lr-king-board__state">正在同步全服荣耀榜……</div>
      ) : error ? (
        <div className="lr-king-board__state is-error">{error}</div>
      ) : entries.length === 0 ? (
        <div className="lr-king-board__state">
          {onlyKing ? "当前尚未有玩家登顶王阶，成为全服 #001 裂谷至高王吧！" : "暂无上榜玩家，完成对局后自动同步上榜。"}
        </div>
      ) : (
        <div className="lr-king-board__list">
          {entries.map((entry) => {
            const tierMeta = getAchievementTierMeta(entry.tier);
            const kingCode = formatKingRankCode(entry.kingRank);
            const isSelf = Boolean(currentUserId && entry.userId === currentUserId);
            return (
              <article
                key={entry.userId}
                className={`lr-king-board__row${isSelf ? " is-self" : ""}${entry.tier === "king" ? " is-king" : ""}`}
              >
                <span className={`lr-king-board__rank${entry.rank <= 3 ? " is-top3" : ""}`}>
                  {kingCode || `#${entry.rank}`}
                </span>

                <div className="lr-king-board__gem">
                  <RiftFoilGem tier={entry.tier} size={34} interactive />
                </div>

                <div className="lr-king-board__user">
                  <div className="lr-king-board__name-row">
                    <strong>{entry.displayName}</strong>
                    {entry.leagueRiftId && <small>#{entry.leagueRiftId}</small>}
                    {isSelf && <em className="lr-king-board__self-tag">你</em>}
                  </div>
                  <div className="lr-king-board__sub">
                    <span style={{ color: tierMeta.accentHex }}>{entry.tierName}</span>
                    <span>「{entry.equippedTitle}」</span>
                  </div>
                </div>

                <div className="lr-king-board__badges">
                  {entry.equippedBadges.slice(0, 3).map((badge) => (
                    <span key={badge.id} className="lr-king-board__badge-chip" title={`${badge.title} · ${getAchievementTierMeta(badge.tier).name}`}>
                      <RiftFoilGem tier={badge.tier} size={16} interactive={false} />
                      <span>{badge.title}</span>
                    </span>
                  ))}
                </div>

                <div className="lr-king-board__pts">
                  <strong>{entry.totalPoints.toLocaleString()}</strong>
                  <small>点数</small>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
