import { useMemo, useState } from "react";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_TIERS,
  formatKingRankCode,
  getAchievementTierMeta,
  type AchievementCategoryId,
  type AchievementLoadout,
  type AchievementSnapshot,
  type AchievementTierId,
} from "@leaguerift/domain/achievements";
import { PageContainer } from "../../ui/primitives";
import { UiSelect, type UiSelectOption } from "../../ui/UiSelect";
import { KingLeaderboardPanel } from "./components/KingLeaderboardPanel";
import { RiftFoilGem } from "./components/RiftFoilGem";
import "./AchievementsPage.css";

export interface AchievementsPageProps {
  snapshot: AchievementSnapshot;
  loadout: AchievementLoadout;
  kingRank?: number | null;
  rarityByAchievementId?: Record<string, number>;
  currentUserId?: string;
  includeCloud?: boolean;
  onBack: () => void;
  onToggleAvatarGem: () => void;
  onToggleEquipBadge: (achievementId: string) => void;
  onChangeTitle: (title: string | null) => void;
}

type CategoryFilter = "all" | AchievementCategoryId;
type StatusFilter = "all" | "unlocked" | "locked" | AchievementTierId;
type SortMode = "smart" | "tier" | "progress";

const STATUS_OPTIONS: UiSelectOption[] = [
  { value: "all", label: "全部状态" },
  { value: "unlocked", label: "仅已解锁" },
  { value: "locked", label: "仅未解锁" },
  ...ACHIEVEMENT_TIERS.map((tier) => ({
    value: tier.id,
    label: `仅${tier.name}`,
  })),
];

const SORT_OPTIONS: UiSelectOption[] = [
  { value: "smart", label: "综合推荐" },
  { value: "tier", label: "按已达阶位" },
  { value: "progress", label: "按当前进度" },
];

/**
 * LeagueRift 独立成就系统主页面（裂谷荣誉殿堂）。
 * 从概览页「成长徽章 → 扩展 ↗」或头像下无边框铝箔宝石进入，支持 7 阶宝石图鉴预览、
 * 6 大赛道筛选及「1 主宝石 + 最多 3 勋章 + 专属称号」实时佩戴配置。
 */
export function AchievementsPage({
  snapshot,
  loadout,
  kingRank = null,
  rarityByAchievementId = {},
  currentUserId,
  includeCloud = true,
  onBack,
  onToggleAvatarGem,
  onToggleEquipBadge,
  onChangeTitle,
}: AchievementsPageProps) {
  const [activeTab, setActiveTab] = useState<"hall" | "leaderboard">("hall");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("smart");
  const [inspectedTierId, setInspectedTierId] = useState<AchievementTierId>(snapshot.tier.id);

  const visibleCategories = useMemo(
    () => includeCloud
      ? ACHIEVEMENT_CATEGORIES
      : ACHIEVEMENT_CATEGORIES.filter((item) => item.scope === "local"),
    [includeCloud],
  );

  const categoryStats = useMemo(() => {
    const map = new Map<AchievementCategoryId, { unlocked: number; total: number; points: number }>();
    for (const cat of visibleCategories) {
      map.set(cat.id, { unlocked: 0, total: 0, points: 0 });
    }
    for (const item of snapshot.items) {
      const bucket = map.get(item.definition.category);
      if (!bucket) continue;
      bucket.total += 1;
      if (item.unlocked) bucket.unlocked += 1;
      bucket.points += item.earnedPoints;
    }
    return map;
  }, [snapshot.items, visibleCategories]);

  const titleOptions = useMemo<UiSelectOption[]>(() => {
    const defaultLabel = `${snapshot.tier.defaultTitle}（随阶位默认）`;
    return [
      { value: "__default__", label: defaultLabel },
      ...snapshot.unlockedTitles
        .filter((title) => title !== snapshot.tier.defaultTitle)
        .map((title) => ({ value: title, label: title })),
    ];
  }, [snapshot.tier.defaultTitle, snapshot.unlockedTitles]);

  const equippedItems = useMemo(() => {
    const byId = new Map(snapshot.items.map((item) => [item.definition.id, item]));
    return loadout.equippedBadgeIds
      .map((id) => byId.get(id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [loadout.equippedBadgeIds, snapshot.items]);

  const filteredItems = useMemo(() => {
    const list = snapshot.items.filter((item) => {
      if (categoryFilter !== "all" && item.definition.category !== categoryFilter) return false;
      if (statusFilter === "unlocked") return item.unlocked;
      if (statusFilter === "locked") return !item.unlocked;
      if (statusFilter !== "all") return item.unlockedTier === statusFilter;
      return true;
    });

    const equippedSet = new Set(loadout.equippedBadgeIds);
    return list.slice().sort((a, b) => {
      if (sortMode === "tier") {
        const aOrder = a.unlockedTier ? getAchievementTierMeta(a.unlockedTier).order : -1;
        const bOrder = b.unlockedTier ? getAchievementTierMeta(b.unlockedTier).order : -1;
        if (aOrder !== bOrder) return bOrder - aOrder;
        return b.progressPercent - a.progressPercent;
      }
      if (sortMode === "progress") {
        if (a.maxed !== b.maxed) return a.maxed ? -1 : 1;
        return b.progressPercent - a.progressPercent;
      }
      const aEq = equippedSet.has(a.definition.id) ? 1 : 0;
      const bEq = equippedSet.has(b.definition.id) ? 1 : 0;
      if (aEq !== bEq) return bEq - aEq;
      if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
      return b.earnedPoints - a.earnedPoints || b.progressPercent - a.progressPercent;
    });
  }, [categoryFilter, loadout.equippedBadgeIds, snapshot.items, sortMode, statusFilter]);

  const inspectedTier = getAchievementTierMeta(inspectedTierId);
  const ringCircumference = 276.46;
  const ringDash = Math.round((ringCircumference * snapshot.tierProgressPercent) / 100);
  const activeTitleDisplay = loadout.equippedTitle ?? snapshot.tier.defaultTitle;
  const kingCode = formatKingRankCode(kingRank);

  return (
    <section className="page active feature-page lr-ach-page">
      <PageContainer className="lr-ach-page__container">
        {/* 顶部返回、视图切换与阶位统计栏 */}
        <header className="lr-ach-page__topbar">
          <div className="lr-ach-page__topbar-left">
            <button
              type="button"
              className="lr-ach-page__back-btn"
              onClick={onBack}
            >
              <span aria-hidden="true">←</span>
              <span>返回概览</span>
            </button>
            <div>
              <span className="lr-ach-page__kicker">LEAGUERIFT EXCLUSIVE</span>
              <h1>裂谷成就系统</h1>
            </div>
            {includeCloud && (
              <div className="lr-ach-page__mode-tabs" role="tablist" aria-label="成就系统视图切换">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "hall"}
                  className={activeTab === "hall" ? "is-active" : ""}
                  onClick={() => setActiveTab("hall")}
                >
                  成就殿堂
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "leaderboard"}
                  className={activeTab === "leaderboard" ? "is-active" : ""}
                  onClick={() => setActiveTab("leaderboard")}
                >
                  王阶荣耀榜
                </button>
              </div>
            )}
          </div>

          <div className="lr-ach-page__tier-pills" aria-label="各阶位已达成成就数量">
            {ACHIEVEMENT_TIERS.map((tier) => (
              <span key={tier.id} className="lr-ach-page__tier-pill" title={`${tier.name}：${snapshot.tierCounts[tier.id]} 项`}>
                <i style={{ background: tier.accentHex }} />
                <span>{tier.name.replace("阶", "")}</span>
                <strong>{snapshot.tierCounts[tier.id]}</strong>
              </span>
            ))}
          </div>
        </header>

        {/* Hero 概览与佩戴槽位面板 */}
        <section className="lr-ach-page__hero">
          <div className="lr-ach-page__score-block">
            <div className="lr-ach-page__ring-box">
              <svg className="lr-ach-page__ring-svg" viewBox="0 0 100 100" aria-hidden="true">
                <circle cx="50" cy="50" r="44" stroke="rgba(148,163,184,0.16)" strokeWidth="5" fill="none" />
                <circle
                  cx="50"
                  cy="50"
                  r="44"
                  stroke={snapshot.tier.accentHex}
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${ringDash} ${ringCircumference}`}
                />
              </svg>
              <div className="lr-ach-page__ring-gem">
                <RiftFoilGem tier={snapshot.tier.id} size={58} interactive />
              </div>
            </div>

            <div className="lr-ach-page__score-copy">
              <div className="lr-ach-page__score-meta">
                <strong style={{ color: snapshot.tier.accentHex }}>
                  {snapshot.tier.name}{kingCode ? ` ${kingCode}` : ""}
                </strong>
                <span>「{activeTitleDisplay}」</span>
              </div>
              <div className="lr-ach-page__score-num">{snapshot.totalPoints.toLocaleString()}</div>
              <div className="lr-ach-page__score-sub">
                已解锁 {snapshot.unlockedCount}/{snapshot.totalCount} 项成就 ·{" "}
                {snapshot.nextTier
                  ? `距${snapshot.nextTier.name}还差 ${(snapshot.nextTier.minTotalPoints - snapshot.totalPoints).toLocaleString()} 点`
                  : "已登顶王阶最高殿堂"}
              </div>
            </div>
          </div>

          <div className="lr-ach-page__loadout">
            <div className="lr-ach-page__loadout-head">
              <div>
                <h2>专属宝石与勋章佩戴</h2>
                <p>无边框铝箔主宝石自动挂载在头像正下方，可自由选配最多 {snapshot.tier.maxEquippedBadges} 枚精选勋章</p>
              </div>
              <div className="lr-ach-page__loadout-controls">
                <button
                  type="button"
                  className={`lr-ach-page__toggle-btn${loadout.showAvatarGem ? " is-active" : ""}`}
                  onClick={onToggleAvatarGem}
                >
                  {loadout.showAvatarGem ? "头像宝石：已佩戴" : "头像宝石：已隐藏"}
                </button>
                <UiSelect
                  value={loadout.equippedTitle ?? "__default__"}
                  options={titleOptions}
                  onChange={(value) => onChangeTitle(value === "__default__" ? null : value)}
                  ariaLabel="选择当前佩戴称号"
                  variant="compact"
                  className="lr-ach-page__title-select"
                />
              </div>
            </div>

            <div className="lr-ach-page__slots">
              {[0, 1, 2].map((slotIndex) => {
                const lockedSlot = slotIndex >= snapshot.tier.maxEquippedBadges;
                if (lockedSlot) {
                  const needTier = slotIndex === 1 ? "黄金阶" : "钻石阶";
                  return (
                    <div key={slotIndex} className="lr-ach-page__slot is-locked">
                      <span>升至 {needTier} 解锁槽位 {slotIndex + 1}</span>
                    </div>
                  );
                }
                const item = equippedItems[slotIndex];
                if (!item) {
                  return (
                    <div key={slotIndex} className="lr-ach-page__slot is-empty">
                      <span>+ 在下方列表点击「佩戴」填入槽位 {slotIndex + 1}</span>
                    </div>
                  );
                }
                const badgeTier = item.unlockedTier ?? "bronze";
                const tierMeta = getAchievementTierMeta(badgeTier);
                return (
                  <div key={slotIndex} className="lr-ach-page__slot is-filled" style={{ borderColor: `${tierMeta.accentHex}66` }}>
                    <RiftFoilGem tier={badgeTier} size={28} interactive={false} />
                    <div className="lr-ach-page__slot-info">
                      <strong>{item.definition.title}</strong>
                      <small style={{ color: tierMeta.accentHex }}>{tierMeta.name}</small>
                    </div>
                    <button
                      type="button"
                      className="lr-ach-page__unequip-btn"
                      onClick={() => onToggleEquipBadge(item.definition.id)}
                    >
                      卸下
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7 阶无边框铝箔宝石进化图鉴条 */}
        <section className="lr-ach-page__ladder" aria-label="七阶无边框宝石进化图鉴">
          <div className="lr-ach-page__ladder-head">
            <strong>7 阶无边框铝箔宝石图鉴</strong>
            <span>
              <b style={{ color: inspectedTier.accentHex }}>{inspectedTier.name}</b>
              （{inspectedTier.minTotalPoints.toLocaleString()} 点起）· {inspectedTier.gemStyleLabel} · {inspectedTier.unlockPerk}
            </span>
          </div>
          <div className="lr-ach-page__ladder-grid">
            {ACHIEVEMENT_TIERS.map((tier) => {
              const reached = snapshot.totalPoints >= tier.minTotalPoints;
              const selected = tier.id === inspectedTierId;
              return (
                <button
                  key={tier.id}
                  type="button"
                  className={`lr-ach-page__ladder-item${selected ? " is-selected" : ""}${reached ? " is-reached" : ""}`}
                  style={selected ? { borderColor: tier.accentHex } : undefined}
                  onClick={() => setInspectedTierId(tier.id)}
                >
                  <RiftFoilGem tier={tier.id} size={42} interactive />
                  <strong style={reached || selected ? { color: tier.accentHex } : undefined}>{tier.name}</strong>
                  <small>{tier.minTotalPoints.toLocaleString()}+</small>
                </button>
              );
            })}
          </div>
        </section>

        {/* 下部主体：王阶荣耀榜 或 左侧 6 大赛道导航 + 右侧筛选与成就卡片流 */}
        {includeCloud && activeTab === "leaderboard" ? (
          <KingLeaderboardPanel currentUserId={currentUserId} />
        ) : (
        <div className="lr-ach-page__workspace">
          <aside className="lr-ach-page__sidebar" aria-label="成就赛道导航">
            <button
              type="button"
              className={`lr-ach-page__cat-btn${categoryFilter === "all" ? " is-active" : ""}`}
              onClick={() => setCategoryFilter("all")}
            >
              <div>
                <strong>全部成就</strong>
                <small>完整荣誉目录</small>
              </div>
              <span>{snapshot.unlockedCount}/{snapshot.totalCount}</span>
            </button>

            {visibleCategories.map((cat) => {
              const stat = categoryStats.get(cat.id) ?? { unlocked: 0, total: 0, points: 0 };
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`lr-ach-page__cat-btn${active ? " is-active" : ""}`}
                  style={active ? { borderColor: `${cat.accentHex}88` } : undefined}
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  <div>
                    <strong>
                      <i className="lr-ach-page__cat-dot" style={{ background: cat.accentHex }} />
                      {cat.name}
                    </strong>
                    <small>{cat.subtitle}</small>
                  </div>
                  <span>{stat.unlocked}/{stat.total}</span>
                </button>
              );
            })}
          </aside>

          <div className="lr-ach-page__content">
            <div className="lr-ach-page__toolbar">
              <div className="lr-ach-page__toolbar-title">
                <strong>
                  {categoryFilter === "all"
                    ? "全部成就列表"
                    : visibleCategories.find((item) => item.id === categoryFilter)?.name ?? "成就列表"}
                </strong>
                <span>共 {filteredItems.length} 项</span>
              </div>
              <div className="lr-ach-page__filters">
                <UiSelect
                  value={statusFilter}
                  options={STATUS_OPTIONS}
                  onChange={(value) => setStatusFilter(value as StatusFilter)}
                  ariaLabel="按阶位或解锁状态筛选"
                  variant="compact"
                  className="lr-ach-page__filter-select"
                />
                <UiSelect
                  value={sortMode}
                  options={SORT_OPTIONS}
                  onChange={(value) => setSortMode(value as SortMode)}
                  ariaLabel="成就排序方式"
                  variant="compact"
                  className="lr-ach-page__filter-select"
                />
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="lr-ach-page__empty">当前筛选条件下暂无匹配成就，可切换筛选条件或继续对局解锁。</div>
            ) : (
              <div className="lr-ach-page__grid">
                {filteredItems.map((item) => {
                  const isHiddenLocked = Boolean(item.definition.hidden && !item.unlocked);
                  const gemTier = item.unlockedTier ?? "bronze";
                  const tierMeta = getAchievementTierMeta(gemTier);
                  const isEquipped = loadout.equippedBadgeIds.includes(item.definition.id);

                  return (
                    <article
                      key={item.definition.id}
                      className={`lr-ach-page__card${item.unlocked ? " is-unlocked" : ""}${isEquipped ? " is-equipped" : ""}`}
                      style={isEquipped ? { borderColor: `${tierMeta.accentHex}99` } : undefined}
                    >
                      <div className="lr-ach-page__card-top">
                        <div className="lr-ach-page__card-gem">
                          <RiftFoilGem tier={gemTier} size={46} locked={!item.unlocked} interactive={item.unlocked} />
                        </div>

                        <div className="lr-ach-page__card-copy">
                          <div className="lr-ach-page__card-title-row">
                            <h3>{isHiddenLocked ? "??? 神秘裂谷彩蛋" : item.definition.title}</h3>
                            <span
                              className="lr-ach-page__card-tier"
                              style={item.unlocked ? { color: tierMeta.accentHex, borderColor: `${tierMeta.accentHex}55` } : undefined}
                            >
                              {item.unlocked ? tierMeta.name : "未解锁"}
                            </span>
                            {item.earnedPoints > 0 && (
                              <small className="lr-ach-page__card-pts">+{item.earnedPoints} 分</small>
                            )}
                          </div>
                          <p>
                            {isHiddenLocked
                              ? (item.definition.hiddenHint ?? "达成隐藏条件后自动点亮专属晶石。")
                              : item.definition.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          className={`lr-ach-page__equip-btn${isEquipped ? " is-equipped" : ""}`}
                          disabled={!item.unlocked}
                          onClick={() => onToggleEquipBadge(item.definition.id)}
                        >
                          {isEquipped ? "已佩戴 ✓" : item.unlocked ? "佩戴" : "待解锁"}
                        </button>
                      </div>

                      <div className="lr-ach-page__card-foot">
                        <div className="lr-ach-page__card-meta">
                          <span>
                            称号：「{isHiddenLocked ? "???" : item.definition.rewardTitle}」
                            {rarityByAchievementId[item.definition.id] !== undefined
                              ? ` · 全服 ${rarityByAchievementId[item.definition.id]}% 拥有`
                              : ""}
                          </span>
                          <strong>
                            {item.currentValue} / {item.nextThreshold} {item.definition.unit}
                          </strong>
                        </div>
                        <div className="lr-ach-page__card-bar">
                          <i
                            style={{
                              width: `${item.progressPercent}%`,
                              background: item.unlocked
                                ? `linear-gradient(90deg, ${tierMeta.accentHex}, #67e8f9)`
                                : undefined,
                            }}
                          />
                        </div>
                        <div className="lr-ach-page__steps" aria-label="七阶进度刻度">
                          {item.definition.steps.map((step) => {
                            const reached = item.currentValue >= step.threshold;
                            const stepMeta = getAchievementTierMeta(step.tier);
                            return (
                              <span
                                key={step.tier}
                                className={reached ? "is-reached" : ""}
                                title={`${stepMeta.name}：${step.threshold}${item.definition.unit}（+${step.points}分）`}
                                style={reached ? { background: stepMeta.accentHex } : undefined}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        )}
      </PageContainer>
    </section>
  );
}
