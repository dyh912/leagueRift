import type { AchievementLoadout } from "@leaguerift/domain/achievements";

const STORAGE_PREFIX = "leaguerift.achievements.loadout.v1:";
const listeners = new Set<() => void>();

function normalizeScope(scopeKey?: string): string {
  const trimmed = (scopeKey ?? "").trim().toLowerCase();
  return trimmed || "local-default";
}

function storageKey(scopeKey?: string): string {
  return `${STORAGE_PREFIX}${normalizeScope(scopeKey)}`;
}

function notifyListeners(): void {
  listeners.forEach((listener) => listener());
}

/** 订阅本地成就佩戴配置变更（概览页与成就系统页实时同步） */
export function subscribeAchievementLoadout(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 读取指定账号的成就佩戴配置 */
export function readAchievementLoadout(scopeKey?: string): Partial<AchievementLoadout> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey(scopeKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    return {
      showAvatarGem: typeof record.showAvatarGem === "boolean" ? record.showAvatarGem : true,
      equippedBadgeIds: Array.isArray(record.equippedBadgeIds)
        ? record.equippedBadgeIds.filter((item): item is string => typeof item === "string")
        : [],
      equippedTitle: typeof record.equippedTitle === "string" ? record.equippedTitle : null,
    };
  } catch {
    return null;
  }
}

/** 写入指定账号的成就佩戴配置并广播刷新 */
export function writeAchievementLoadout(scopeKey: string | undefined, loadout: AchievementLoadout): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(scopeKey), JSON.stringify(loadout));
  } catch {
    // 忽略浏览器隐私模式或配额异常
  }
  notifyListeners();
}
