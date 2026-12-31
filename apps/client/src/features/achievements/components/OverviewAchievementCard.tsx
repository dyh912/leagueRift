import { useMemo } from "react";
import {
  getAchievementTierMeta,
  type AchievementLoadout,
  type AchievementSnapshot,
  type EvaluatedAchievement,
} from "@leaguerift/domain/achievements";
import { RiftFoilGem } from "./RiftFoilGem";
import "./OverviewAchievementCard.css";

export interface OverviewAchievementCardProps {
  snapshot: AchievementSnapshot;
  loadout: AchievementLoadout;
  onExpand: () => void;
}

/** 挑选概览侧栏最值得展示的 5 项成就：已佩戴优先，其次已解锁高阶，最后接近达成的进行中项 */
function selectOverviewHighlights(
  snapshot: AchievementSnapshot,
  equippedIds: readonly string[],
): EvaluatedAchievement[] {
  const equippedSet = new Set(equippedIds);
  const scored = snapshot.items
    .filter((item) => !item.definition.hidden || item.unlocked)
    .slice()
    .sort((a, b) => {
      const aEq = equippedSet.has(a.definition.id) ? 1 : 0;
      const bEq = equippedSet.has(b.definition.id) ? 1 : 0;
      if (aEq !== bEq) return bEq - aEq;
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      if (a.earnedPoints !== b.earnedPoints) return b.earnedPoints - a.earnedPoints;
      return b.progressPercent - a.progressPercent;
    });
  return scored.slice(0, 5);
}

/**
 * 概览页右侧「成就系统 / 成长徽章」精简卡片。
 * 保留原有紧凑阅读节奏，新增无边框铝箔总阶位速览与「扩展 ↗」直达按钮。
 */
export function OverviewAchievementCard({
  snapshot,
  loadout,
  onExpand,
}: OverviewAchievementCardProps) {
  const highlights = useMemo(
    () => selectOverviewHighlights(snapshot, loadout.equippedBadgeIds),
    [loadout.equippedBadgeIds, snapshot],
  );

  return (
    <section className="rift-panel rift-achievement-panel lr-ach-card">
      <div className="rift-panel-heading lr-ach-card__header">
        <div>
          <span className="rift-section-kicker">成就系统</span>
          <h3>成长徽章</h3>
        </div>
        <div className="lr-ach-card__actions">
          <span className="rift-achievement-total">
            已解锁 {snapshot.unlockedCount}/{snapshot.totalCount}
          </span>
          <button
            type="button"
            className="lr-ach-card__expand-btn"
            onClick={onExpand}
            aria-label="扩展进入完整成就系统"
          >
            <span>扩展</span>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        className="lr-ach-card__tier-banner"
        onClick={onExpand}
        aria-label={`当前成就阶位${snapshot.tier.name}，总点数 ${snapshot.totalPoints}，点击进入成就系统`}
      >
        <RiftFoilGem tier={snapshot.tier.id} size={34} interactive />
        <div className="lr-ach-card__tier-copy">
          <div className="lr-ach-card__tier-line">
            <strong style={{ color: snapshot.tier.accentHex }}>{snapshot.tier.name}</strong>
            <span>{snapshot.totalPoints.toLocaleString()} 点数</span>
          </div>
          <div className="lr-ach-card__tier-bar">
            <i style={{ width: `${snapshot.tierProgressPercent}%`, background: snapshot.tier.accentHex }} />
          </div>
          <small>
            {snapshot.nextTier
              ? `距${snapshot.nextTier.name}还差 ${(snapshot.nextTier.minTotalPoints - snapshot.totalPoints).toLocaleString()} 点`
              : "已登顶王阶 · 全平台最高荣耀"}
          </small>
        </div>
        <span className="lr-ach-card__chevron" aria-hidden="true">›</span>
      </button>

      <div className="lr-ach-card__list">
        {highlights.map((item) => {
          const displayTier = item.unlockedTier ?? "bronze";
          const tierMeta = getAchievementTierMeta(displayTier);
          const isEquipped = loadout.equippedBadgeIds.includes(item.definition.id);
          return (
            <button
              key={item.definition.id}
              type="button"
              className={`lr-ach-card__item${item.unlocked ? " is-unlocked" : ""}${isEquipped ? " is-equipped" : ""}`}
              onClick={onExpand}
              title={`${item.definition.title} · ${item.unlocked ? tierMeta.name : "未解锁"} · 点击进入成就系统`}
            >
              <span className="lr-ach-card__gem-cell">
                <RiftFoilGem tier={displayTier} size={28} locked={!item.unlocked} interactive={false} />
              </span>
              <span className="lr-ach-card__item-body">
                <span className="lr-ach-card__item-top">
                  <strong>{item.definition.title}</strong>
                  <em style={item.unlocked ? { color: tierMeta.accentHex } : undefined}>
                    {item.unlocked ? tierMeta.name : "未解锁"}
                  </em>
                  <small>{item.currentValue}/{item.nextThreshold}</small>
                </span>
                <span className="lr-ach-card__item-desc">{item.definition.description}</span>
                <span className="lr-ach-card__item-bar">
                  <i style={{ width: `${item.progressPercent}%` }} />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
