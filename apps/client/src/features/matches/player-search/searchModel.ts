import type { FriendRankingEntry, PlayerSearchFriend, PlayerSearchFriends } from "@leaguerift/game-bridge";
import type { QuickSummoner } from "../history-support/typesAndConstants";

export const currentSearchRegion = "current";

const regions = [
  ["HN1", "艾欧尼亚"],
  ["HN10", "黑色玫瑰"],
  ["NJ100", "联盟一区"],
  ["GZ100", "联盟二区"],
  ["CQ100", "联盟三区"],
  ["TJ100", "联盟四区"],
  ["TJ101", "联盟五区"],
  ["BGP2", "峡谷之巅"],
  ["PBE", "体验服"],
  ["PREPBE", "预体验服"],
] as const;

export const regionReference = [
  ["联盟一区", ["均衡教派", "巨神峰", "教育网", "男爵领域", "皮尔特沃夫", "守望之海", "影流", "祖安"]],
  ["联盟二区", ["暗影岛", "卡拉曼达", "雷瑟守备", "诺克萨斯", "征服之海", "战争学院"]],
  ["联盟三区", ["班德尔城", "裁决之地", "钢铁烈阳", "皮城警备", "水晶之痕"]],
  ["联盟四区", ["比尔吉沃特", "弗雷尔卓德", "扭曲丛林"]],
  ["联盟五区", ["德玛西亚", "巨龙之巢", "恕瑞玛", "无畏先锋"]],
] as const;

export function knownSearchPlatform(raw?: string | null): string | undefined {
  const normalized = raw?.trim().toUpperCase().replace(/^TENCENT_/, "");
  return regions.find(([id, name]) => id === normalized || name === raw?.trim())?.[0];
}

export function playerSearchRegions(currentPlatform?: string, currentLabel?: string) {
  if (!currentPlatform) return [{ value: currentSearchRegion, label: currentLabel || "当前大区" }];
  return regions
    .filter(([platform]) => platform !== "PREPBE" || platform === currentPlatform)
    .map(([platform, label]) => platform === currentPlatform
      ? { value: currentSearchRegion, label: `${label}（当前）` }
      : { value: platform, label });
}

export const puuidPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export function parsePlayerSearchInput(input: string) {
  const text = input.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/gu, "")
    .replace(/＃/g, "#").trim();
  if (!text) return { kind: "empty", query: "" } as const;
  if (Array.from(text).length > 128) return { kind: "invalid", query: text } as const;
  if (puuidPattern.test(text)) return { kind: "puuid", query: text.toLowerCase() } as const;
  const parts = text.split("#").map((part) => part.trim());
  if (parts.length === 1) return { kind: "name", query: text } as const;
  return parts.length === 2 && parts.every(Boolean)
    ? { kind: "exact", query: parts.join("#") } as const
    : { kind: "invalid", query: text } as const;
}

export function searchPlayerKey(profile: { platformId?: string | null; id: string }): string {
  return `${profile.platformId ?? "local"}:${profile.id}`.toLowerCase();
}

export function matchesSidebarFilter(player: { gameName: string; tagLine?: string | null }, filter: string): boolean {
  const key = (value: string) => value.toLowerCase().replace(/＃/g, "#").replace(/\s+/g, "");
  return key(`${player.gameName}#${player.tagLine ?? ""}`).includes(key(filter));
}

function friendOrder(friend: PlayerSearchFriend): number {
  switch (friend.availability.toLowerCase()) {
    case "dnd": return 0;
    case "chat":
    case "online": return 1;
    case "away": return 2;
    default: return 3;
  }
}

export function sortSearchFriends(entries: PlayerSearchFriend[]): PlayerSearchFriend[] {
  return [...entries].sort((left, right) => friendOrder(left) - friendOrder(right)
    || left.gameName.localeCompare(right.gameName, "zh-CN"));
}

export function friendSearchProfile(friend: PlayerSearchFriend, context: PlayerSearchFriends): FriendRankingEntry {
  return {
    id: friend.id,
    gameName: friend.gameName,
    tagLine: friend.tagLine ?? undefined,
    profileIconId: friend.profileIconId ?? undefined,
    platformId: context.platformId ?? undefined,
    region: context.region ?? undefined,
    availability: friend.availability,
    gameStatus: "League 好友",
    isCurrentUser: false,
    privacy: "UNKNOWN",
    privacySource: null,
    ranked: [],
  };
}

export function quickSummonerFromProfile(profile: FriendRankingEntry): QuickSummoner {
  return {
    id: profile.id, gameName: profile.gameName, tagLine: profile.tagLine, profileIconId: profile.profileIconId,
    region: profile.region, platformId: profile.platformId, label: profile.gameStatus || "最近访问",
    availability: profile.availability, gameStatus: profile.gameStatus, kind: "friend", friend: profile,
  };
}
