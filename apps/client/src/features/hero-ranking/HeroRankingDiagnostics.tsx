import { useGameDataContext } from "../game-data/GameDataProvider";
import { SettingsRow, SettingsSection, SettingsStatus } from "../settings/SettingsControls";
import { heroRankingReasonLabels } from "./heroRanking.types";
import { useHeroRankingDiagnostics } from "./useHeroRankingDiagnostics";

export function HeroRankingDiagnostics() {
  const { session, ranking, failed } = useHeroRankingDiagnostics();
  const { champions } = useGameDataContext();
  const last = ranking?.lastResult;
  const sessionMessage = !session ? (failed ? "诊断暂不可用" : "正在检测") : session.available
    ? `可用${session.ageSeconds != null ? ` · ${session.ageSeconds} 秒前更新` : ""}`
    : session.ageSeconds != null ? "会话已过期" : "WeGame 会话未建立";
  return <SettingsSection eyebrow="数据源 / 诊断" title="WeGame 英雄排名" description="请保持 WeGame 登录。LeagueRift 需要正常授权的本地会话才能查询排名。">
    <SettingsRow title="WeGame 本地连接" description="显示本地授权桥接状态；不代表 WeGame 登录验证结果。"><SettingsStatus tone={session?.brokerReady ? "ok" : "warn"}>{session?.brokerReady ? "已连接" : "未连接"}</SettingsStatus></SettingsRow>
    <SettingsRow title="会话" description={session?.available ? undefined : "LeagueRift 当前没有可用的本地授权会话。"}><SettingsStatus tone={session?.available ? "ok" : "warn"}>{sessionMessage}</SettingsStatus></SettingsRow>
    <SettingsRow title="英雄排行接口" description={last?.checkedAt ? `最近检查：${new Date(last.checkedAt).toLocaleString("zh-CN")}` : "尚未查询"}><SettingsStatus tone={last && !last.reason ? "ok" : "warn"}>{last?.reason ? heroRankingReasonLabels[last.reason] : last ? "正常" : "尚未查询"}</SettingsStatus></SettingsRow>
    <SettingsRow title="缓存" description="榜单分页 20 分钟；未进入前 100 的完整扫描结果 5 分钟。">{ranking?.cachedPages ?? 0} pages</SettingsRow>
    <SettingsRow title="最近请求" description={last ? `${last.region ?? "未知大区"} · ${champions[last.championId]?.name ?? `英雄 ${last.championId}`}` : "尚未查询"}>{last?.placements.map((p) => `${p.scopeLabel} #${p.rank}`).join(" · ") || (last?.status === "not-found" ? "暂无前100英雄排名" : "—")}</SettingsRow>
  </SettingsSection>;
}
