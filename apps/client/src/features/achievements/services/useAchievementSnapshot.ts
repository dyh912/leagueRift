import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  normalizeAchievementLoadout,
  type AchievementLoadout,
  type AchievementSnapshot,
  type CloudAchievementSummary,
} from "@leaguerift/domain/achievements";
import { isFreeEditionBuild } from "../../../app/edition";
import { listSavedPlayers, subscribeSavedPlayers, type SavedPlayerRecord } from "../../saved-players/savedPlayersApi";
import {
  fetchCloudAchievementSummary,
  saveCloudAchievementEquip,
  syncCloudAchievementMetrics,
} from "../api/achievementsCloudApi";
import {
  buildLocalAchievementSnapshot,
  collectAchievementMetrics,
  type LocalAchievementInput,
} from "./localAchievementEvaluator";
import {
  readAchievementLoadout,
  subscribeAchievementLoadout,
  writeAchievementLoadout,
} from "./achievementLoadoutStorage";

export interface UseAchievementSnapshotResult {
  snapshot: AchievementSnapshot;
  loadout: AchievementLoadout;
  kingRank: number | null;
  rarityByAchievementId: Record<string, number>;
  toggleAvatarGem: () => void;
  toggleEquipBadge: (achievementId: string) => void;
  setEquippedTitle: (title: string | null) => void;
}

/**
 * 统一消费本机战绩、小本本标记、云端权威成就与佩戴配置的 Hook。
 * - 免费版/离线模式：纯本地实时结算与本地佩戴持久化，零网络请求；
 * - Pro 已登录模式：自动同步本机指标至云端并合并权威数据，返回王阶编号与全服稀有度。
 */
export function useAchievementSnapshot(
  input: Omit<LocalAchievementInput, "savedPlayers"> & {
    scopeKey?: string;
    cloudUserId?: string;
  },
): UseAchievementSnapshotResult {
  const [savedPlayers, setSavedPlayers] = useState<SavedPlayerRecord[]>([]);
  const [loadoutTick, setLoadoutTick] = useState(0);
  const [cloudSummary, setCloudSummary] = useState<CloudAchievementSummary | null>(null);
  const lastSyncedSignatureRef = useRef<string>("");

  const scopeKey = input.scopeKey || input.cloudUserId || input.selfPuuid || "local-default";
  const cloudSyncEnabled = Boolean(!isFreeEditionBuild && input.includeCloud && input.cloudUserId);

  useEffect(() => {
    let active = true;
    const load = () => {
      void listSavedPlayers({ selfPuuid: input.selfPuuid || undefined, limit: 500 })
        .then((rows) => {
          if (active) setSavedPlayers(rows);
        })
        .catch(() => {
          if (active) setSavedPlayers([]);
        });
    };
    load();
    const unsubscribe = subscribeSavedPlayers(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [input.selfPuuid]);

  useEffect(() => subscribeAchievementLoadout(() => setLoadoutTick((tick) => tick + 1)), []);

  const localMetrics = useMemo(
    () => collectAchievementMetrics({
      matches: input.matches,
      selfPuuid: input.selfPuuid,
      championCount: input.championCount,
      soloRankedGames: input.soloRankedGames,
      savedPlayers,
      automationEnabledCount: input.automationEnabledCount,
      soloDuelCount: input.soloDuelCount,
      tournamentCount: input.tournamentCount,
      friendsCount: input.friendsCount,
      voiceCount: input.voiceCount,
      includeCloud: input.includeCloud,
    }),
    [
      input.automationEnabledCount,
      input.championCount,
      input.friendsCount,
      input.includeCloud,
      input.matches,
      input.selfPuuid,
      input.soloDuelCount,
      input.soloRankedGames,
      input.tournamentCount,
      input.voiceCount,
      savedPlayers,
    ],
  );

  const localSnapshot = useMemo(
    () => buildLocalAchievementSnapshot({
      matches: input.matches,
      selfPuuid: input.selfPuuid,
      championCount: input.championCount,
      soloRankedGames: input.soloRankedGames,
      savedPlayers,
      automationEnabledCount: input.automationEnabledCount,
      soloDuelCount: input.soloDuelCount,
      tournamentCount: input.tournamentCount,
      friendsCount: input.friendsCount,
      voiceCount: input.voiceCount,
      includeCloud: input.includeCloud,
    }),
    [
      input.automationEnabledCount,
      input.championCount,
      input.friendsCount,
      input.includeCloud,
      input.matches,
      input.selfPuuid,
      input.soloDuelCount,
      input.soloRankedGames,
      input.tournamentCount,
      input.voiceCount,
      savedPlayers,
    ],
  );

  const applyCloudSummary = useCallback((summary: CloudAchievementSummary | null) => {
    if (!summary) return;
    setCloudSummary(summary);
    writeAchievementLoadout(scopeKey, summary.loadout);
  }, [scopeKey]);

  const localSyncSignature = useMemo(() => JSON.stringify(localMetrics), [localMetrics]);

  // Pro 云端模式：首次拉取权威摘要并在本机指标变化时防抖同步
  useEffect(() => {
    if (!cloudSyncEnabled) {
      setCloudSummary(null);
      lastSyncedSignatureRef.current = "";
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const shouldSyncLocal = lastSyncedSignatureRef.current !== localSyncSignature;

    const timer = setTimeout(() => {
      const run = shouldSyncLocal
        ? syncCloudAchievementMetrics({ metrics: localMetrics })
        : fetchCloudAchievementSummary(controller.signal);

      void run
        .then((summary) => {
          if (!cancelled && summary) {
            lastSyncedSignatureRef.current = localSyncSignature;
            applyCloudSummary(summary);
          }
        })
        .catch(() => {
          // 离线或服务升级期间平滑回退本地实时结算，不阻塞概览与成就页
        });
    }, shouldSyncLocal ? 320 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [applyCloudSummary, cloudSyncEnabled, localMetrics, localSyncSignature]);

  const snapshot = cloudSummary?.snapshot ?? localSnapshot;

  const loadout = useMemo(() => {
    void loadoutTick;
    return normalizeAchievementLoadout(
      readAchievementLoadout(scopeKey) ?? cloudSummary?.loadout,
      snapshot,
    );
  }, [cloudSummary?.loadout, loadoutTick, scopeKey, snapshot]);

  const updateLoadout = useCallback((next: AchievementLoadout) => {
    const normalized = normalizeAchievementLoadout(next, snapshot);
    writeAchievementLoadout(scopeKey, normalized);
    if (cloudSyncEnabled) {
      void saveCloudAchievementEquip(normalized)
        .then((summary) => {
          if (summary) applyCloudSummary(summary);
        })
        .catch(() => undefined);
    }
  }, [applyCloudSummary, cloudSyncEnabled, scopeKey, snapshot]);

  const toggleAvatarGem = useCallback(() => {
    updateLoadout({
      ...loadout,
      showAvatarGem: !loadout.showAvatarGem,
    });
  }, [loadout, updateLoadout]);

  const toggleEquipBadge = useCallback((achievementId: string) => {
    const exists = loadout.equippedBadgeIds.includes(achievementId);
    const maxSlots = snapshot.tier.maxEquippedBadges;
    const nextIds = exists
      ? loadout.equippedBadgeIds.filter((id) => id !== achievementId)
      : [...loadout.equippedBadgeIds.slice(-(maxSlots - 1)), achievementId];
    updateLoadout({
      ...loadout,
      equippedBadgeIds: nextIds,
    });
  }, [loadout, snapshot.tier.maxEquippedBadges, updateLoadout]);

  const setEquippedTitle = useCallback((title: string | null) => {
    updateLoadout({
      ...loadout,
      equippedTitle: title,
    });
  }, [loadout, updateLoadout]);

  return {
    snapshot,
    loadout,
    kingRank: cloudSummary?.kingRank ?? null,
    rarityByAchievementId: cloudSummary?.rarityByAchievementId ?? {},
    toggleAvatarGem,
    toggleEquipBadge,
    setEquippedTitle,
  };
}
