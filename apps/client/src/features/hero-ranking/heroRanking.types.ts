export type { HeroRankingDiagnostics, HeroRankingReason, HeroRankingResult, WeGameSessionStatus } from "@leaguerift/game-bridge";
import type { HeroRankingReason } from "@leaguerift/game-bridge";

export const heroRankingReasonLabels: Record<HeroRankingReason, string> = {
  "session-required": "WeGame 会话未建立",
  "session-expired": "会话已过期",
  "verification-required": "WeGame 需要验证，请在 WeGame 中完成验证",
  unauthorized: "WeGame 授权不可用",
  timeout: "英雄排行查询超时",
  "rate-limited": "接口限流，请稍后重试",
  upstream: "英雄排行接口暂不可用",
  "schema-changed": "英雄排行接口结构变化",
  "unsupported-region": "暂不支持该大区",
};
