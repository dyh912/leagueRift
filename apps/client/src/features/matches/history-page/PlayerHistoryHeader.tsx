import { useEffect, useMemo, useState } from "react";
import type { FriendRankingEntry, HeroRankingResult, RecentMatch } from "@leaguerift/game-bridge";
import { getHeroRankings } from "../../../bridge";
import { profileIcon, rankedEmblem, rankedTierName } from "../../../game-data";
import { ProfileAssetImage } from "../../game-data/LolAssetImage";
import { HeroRankingCard } from "../../hero-ranking/HeroRankingCard";
import { buildHeroRankingCandidateIds } from "../../hero-ranking/heroRankingCandidates";
import "../../hero-ranking/heroRanking.css";
import { CopyRiotIdButton } from "../CopyRiotIdButton";

export type PlayerHeaderProfile = Pick<FriendRankingEntry, "id" | "gameName" | "tagLine" | "profileIconId" | "platformId" | "region" | "ranked" | "isCurrentUser" | "championMastery"> & { gameStatus?: string };

function FriendProfileIcon({ profileIconId }: { profileIconId?: number }) {
  const hasProfileIcon = Number.isSafeInteger(profileIconId) && (profileIconId ?? 0) > 0;
  const source = profileIcon(hasProfileIcon ? profileIconId! : 1);
  const fallback = profileIcon(1);
  return <img
    src={source}
    loading="lazy"
    decoding="async"
    alt=""
    onError={(event) => {
      const image = event.currentTarget;
      if (image.dataset.fallbackApplied === "true" || image.src === fallback) {
        image.style.visibility = "hidden";
        return;
      }
      image.dataset.fallbackApplied = "true";
      image.src = fallback;
    }}
  />;
}

function rank(friend: PlayerHeaderProfile, queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR") {
  return friend.ranked.find((entry) => entry.queue === queue && entry.tier !== "NA");
}

function RankCard({
  friend,
  queue,
  label,
}: {
  friend: PlayerHeaderProfile;
  queue: "RANKED_SOLO_5x5" | "RANKED_FLEX_SR";
  label: string;
}) {
  const entry = rank(friend, queue);
  const hasLosses = entry?.losses != null;
  const games = hasLosses ? entry.wins + entry.losses! : 0;
  const winRate = games ? Math.round(entry!.wins / games * 100) : null;
  const record = entry
    ? hasLosses
      ? `${entry.wins} 胜 ${entry.losses} 负 · ${winRate === null ? "—" : `${winRate}%`}`
      : `${entry.wins} 胜 · 负场数据暂不可用`
    : "";
  return <article className="friend-detail-rank">
    {rankedEmblem(entry?.tier) ? <img src={rankedEmblem(entry?.tier)} loading="lazy" decoding="async" alt=""/> : <i/>}
    <div><span>{label}</span><strong>{entry ? `${rankedTierName(entry.tier)}${entry.division && entry.division !== "NA" ? ` ${entry.division}` : ""}` : "未定级"}</strong><small>{entry ? `${entry.leaguePoints} LP · ${record}` : "暂无本赛季排位数据"}</small></div>
  </article>;
}

export function PlayerHistoryHeader({ profile, matches, championNames, championFilter }: {
  profile: PlayerHeaderProfile;
  matches: RecentMatch[];
  championNames?: ReadonlyMap<number, string>;
  championFilter?: number;
}) {
  const [heroRankingExpanded, setHeroRankingExpanded] = useState(false);
  const [heroRanking, setHeroRanking] = useState<HeroRankingResult[]>([]);
  const [heroRankingLoading, setHeroRankingLoading] = useState(false);
  const heroRankingChampionIds = useMemo(
    () => buildHeroRankingCandidateIds(
      matches.slice(0, 20).map((match) => match.championId),
      profile.championMastery?.topChampions.slice(0, 8).map((entry) => entry.championId),
      { currentChampionId: championFilter },
    ),
    [championFilter, profile.championMastery, matches],
  );
  useEffect(() => {
    if (!heroRankingExpanded) return;
    if (!heroRankingChampionIds.length) {
      setHeroRanking([]);
      setHeroRankingLoading(false);
      return;
    }
    let cancelled = false;
    setHeroRanking([]);
    setHeroRankingLoading(true);
    void getHeroRankings({
      gameName: profile.gameName,
      tagLine: profile.tagLine,
      championIds: heroRankingChampionIds,
      region: profile.region,
      platformId: profile.platformId,
    }).then((result) => {
      if (!cancelled) setHeroRanking(result);
    }).catch(() => {
      if (!cancelled) setHeroRanking([{ status: "unavailable", source: "wegame", championId: heroRankingChampionIds[0], placements: [], reason: "upstream" }]);
    }).finally(() => {
      if (!cancelled) setHeroRankingLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [heroRankingExpanded, profile.gameName, profile.platformId, profile.region, profile.tagLine, heroRankingChampionIds]);
  return <section className="friend-detail-hero player-history-header">
      <div className="friend-detail-identity">
        {profile.isCurrentUser ? <ProfileAssetImage id={profile.profileIconId} alt=""/> : <FriendProfileIcon key={`${profile.id}:${profile.profileIconId ?? "default"}`} profileIconId={profile.profileIconId}/>}
        <div><span>{profile.isCurrentUser ? "当前账号" : profile.gameStatus || "League 好友"}</span><h2><b title={profile.gameName}>{profile.gameName}</b><CopyRiotIdButton gameName={profile.gameName} tagLine={profile.tagLine}/></h2><p>{profile.tagLine ? `#${profile.tagLine}` : "国服召唤师"}</p></div>
      </div>
      <HeroRankingCard results={heroRanking} loading={heroRankingLoading} championNames={championNames} expanded={heroRankingExpanded} onToggle={() => setHeroRankingExpanded((value) => !value)}/>
      <RankCard friend={profile} queue="RANKED_SOLO_5x5" label="单双排"/>
      <RankCard friend={profile} queue="RANKED_FLEX_SR" label="灵活排位"/>
    </section>;
}
