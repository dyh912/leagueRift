/**
 * 实时对局分析参数定义。
 *
 * 本模块仅负责选项列表、取值边界与规范化；持久化统一由
 * 带版本号的应用设置存储（`features/settings/settingsStore`）管理，
 * 确保此处所有配置项都遵循单一写入结构。
 */

export type OngoingQueueScope = "all" | "current";
export type OngoingCacheTtlMinutes = 10 | 30 | 60;
import { JUNGLE_MAX_DETAIL_COUNT } from "../matches/jungleSampling";
import type { OpggRegion, OpggTier } from "./opgg/opggAssistant.types";

export const FAST_MATCH_COUNT = 20;

export interface OngoingAnalysisSettings {
  enabled: boolean;
  autoOpenPage: boolean;
  matchCount: number;
  detailCount: number;
  queueScope: OngoingQueueScope;
  lobbyPrefetch: boolean;
  premadeMatchThreshold: number;
  cacheTtlMinutes: OngoingCacheTtlMinutes;
  opgg: OngoingOpggSettings;
}

export interface OngoingOpggSettings {
  enabled: boolean;
  autoFollowPick: boolean;
  region: OpggRegion;
  tier: OpggTier;
  autoApplyRunes: boolean;
  autoApplySpells: boolean;
  autoApplyItems: boolean;
  flashPosition: "auto" | "d" | "f";
}

export const ongoingMatchCountOptions = [20, 30, 50, 100, 150, 200] as const;
export const ongoingDetailCountOptions = [3, 5, 8, 10, 12, 16, 20, 24] as const;
export const ongoingCacheTtlOptions = [10, 30, 60] as const;

export const ongoingMatchCountMin = 20;
export const ongoingMatchCountMax = 200;
export const ongoingDetailCountMin = 1;
export const ongoingDetailCountMax = JUNGLE_MAX_DETAIL_COUNT;
export const defaultPremadeMatchThreshold = 5;

export const defaultOngoingAnalysisSettings: OngoingAnalysisSettings = {
  enabled: true,
  autoOpenPage: true,
  matchCount: 50,
  detailCount: ongoingDetailCountMax,
  queueScope: "current",
  lobbyPrefetch: true,
  premadeMatchThreshold: defaultPremadeMatchThreshold,
  cacheTtlMinutes: 30,
  opgg: {
    enabled: true,
    autoFollowPick: true,
    region: "global",
    tier: "all",
    autoApplyRunes: false,
    autoApplySpells: false,
    autoApplyItems: false,
    flashPosition: "auto",
  },
};

export function clampOngoingMatchCount(value: number): number {
  if (!Number.isFinite(value)) return defaultOngoingAnalysisSettings.matchCount;
  return Math.max(ongoingMatchCountMin, Math.min(ongoingMatchCountMax, Math.trunc(value)));
}

export function clampOngoingDetailCount(value: number): number {
  if (!Number.isFinite(value)) return defaultOngoingAnalysisSettings.detailCount;
  return Math.max(ongoingDetailCountMin, Math.min(ongoingDetailCountMax, Math.trunc(value)));
}

export function normalizeOngoingQueueScope(value: unknown): OngoingQueueScope {
  return value === "all" ? "all" : "current";
}

export function normalizeOngoingCacheTtl(value: unknown): OngoingCacheTtlMinutes {
  const numeric = Number(value);
  return ongoingCacheTtlOptions.includes(numeric as OngoingCacheTtlMinutes)
    ? numeric as OngoingCacheTtlMinutes
    : defaultOngoingAnalysisSettings.cacheTtlMinutes;
}

export function normalizeOngoingAnalysisSettings(raw: unknown): OngoingAnalysisSettings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<OngoingAnalysisSettings>;
  const opgg = (input.opgg && typeof input.opgg === "object" ? input.opgg : {}) as Partial<OngoingOpggSettings>;
  return {
    enabled: input.enabled !== false,
    autoOpenPage: input.autoOpenPage !== false,
    matchCount: clampOngoingMatchCount(
      typeof input.matchCount === "number" ? input.matchCount : defaultOngoingAnalysisSettings.matchCount,
    ),
    detailCount: clampOngoingDetailCount(
      typeof input.detailCount === "number" ? input.detailCount : defaultOngoingAnalysisSettings.detailCount,
    ),
    queueScope: normalizeOngoingQueueScope(input.queueScope),
    lobbyPrefetch: input.lobbyPrefetch !== false,
    premadeMatchThreshold: typeof input.premadeMatchThreshold === "number" && Number.isFinite(input.premadeMatchThreshold)
      ? Math.max(2, Math.min(20, Math.trunc(input.premadeMatchThreshold)))
      : defaultPremadeMatchThreshold,
    cacheTtlMinutes: normalizeOngoingCacheTtl(input.cacheTtlMinutes),
    opgg: {
      enabled: opgg.enabled !== false,
      autoFollowPick: opgg.autoFollowPick !== false,
      region: normalizeOpggRegion(opgg.region),
      tier: normalizeOpggTier(opgg.tier),
      autoApplyRunes: opgg.autoApplyRunes === true,
      autoApplySpells: opgg.autoApplySpells === true,
      autoApplyItems: opgg.autoApplyItems === true,
      flashPosition: normalizeFlashPosition(opgg.flashPosition),
    },
  };
}

export const opggRegionOptions: Array<{ id: OpggRegion; label: string }> = [
  { id: "global", label: "Global" },
  { id: "kr", label: "KR" },
  { id: "na", label: "NA" },
  { id: "euw", label: "EUW" },
  { id: "eune", label: "EUNE" },
  { id: "br", label: "BR" },
  { id: "jp", label: "JP" },
  { id: "oce", label: "OCE" },
  ...(["lan", "las", "tr", "ru", "ph", "sg", "th", "tw", "vn"] as const).map((id) => ({ id, label: id.toUpperCase() })),
];

export const opggTierOptions: Array<{ id: OpggTier; label: string }> = [
  { id: "all", label: "全部" },
  { id: "ibsg", label: "黑铁至黄金" },
  { id: "gold_plus", label: "黄金及以上" },
  { id: "platinum_plus", label: "铂金及以上" },
  { id: "emerald_plus", label: "翡翠及以上" },
  { id: "diamond_plus", label: "钻石及以上" },
  { id: "master", label: "超凡大师" },
  { id: "master_plus", label: "大师及以上" },
  { id: "grandmaster", label: "傲世宗师" },
  { id: "challenger", label: "最强王者" },
];

function normalizeOpggRegion(value: unknown): OpggRegion {
  return opggRegionOptions.some((option) => option.id === value)
    ? value as OpggRegion
    : defaultOngoingAnalysisSettings.opgg.region;
}

function normalizeOpggTier(value: unknown): OpggTier {
  return opggTierOptions.some((option) => option.id === value)
    ? value as OpggTier
    : defaultOngoingAnalysisSettings.opgg.tier;
}

function normalizeFlashPosition(value: unknown): OngoingOpggSettings["flashPosition"] {
  return value === "d" || value === "f" ? value : "auto";
}
