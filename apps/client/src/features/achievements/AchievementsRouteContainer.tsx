import type { LeagueSnapshot, RecentMatch } from "@leaguerift/game-bridge";
import { AchievementsPage } from "./AchievementsPage";
import { useAchievementSnapshot } from "./services/useAchievementSnapshot";

export interface AchievementsRouteContainerProps {
  league?: LeagueSnapshot;
  recentMatches?: RecentMatch[];
  scopeKey?: string;
  automationEnabledCount?: number;
  onBack: () => void;
}

/**
 * 成就系统路由容器：封装本机数据聚合与佩戴状态订阅，保持 App 根路由层轻量干净。
 */
export function AchievementsRouteContainer({
  league,
  recentMatches,
  scopeKey,
  automationEnabledCount = 0,
  onBack,
}: AchievementsRouteContainerProps) {
  const solo = league?.ranked.find((entry) => entry.queue === "RANKED_SOLO_5x5");
  const matches = league?.matches?.length ? league.matches : (recentMatches ?? []);

  const {
    snapshot,
    loadout,
    kingRank,
    rarityByAchievementId,
    toggleAvatarGem,
    toggleEquipBadge,
    setEquippedTitle,
  } = useAchievementSnapshot({
    matches,
    selfPuuid: league?.account?.puuid,
    soloRankedGames: solo ? solo.wins + solo.losses : 0,
    automationEnabledCount,
    soloDuelCount: 0,
    tournamentCount: 0,
    friendsCount: 0,
    voiceCount: 0,
    includeCloud: false,
    scopeKey: scopeKey || league?.account?.puuid,
  });

  return (
    <AchievementsPage
      snapshot={snapshot}
      loadout={loadout}
      kingRank={kingRank}
      rarityByAchievementId={rarityByAchievementId}
      includeCloud={false}
      onBack={onBack}
      onToggleAvatarGem={toggleAvatarGem}
      onToggleEquipBadge={toggleEquipBadge}
      onChangeTitle={setEquippedTitle}
    />
  );
}
