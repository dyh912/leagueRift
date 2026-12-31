import { ChampionAssetImage, ProfileAssetImage } from "../game-data/LolAssetImage";
import { useEffect, useState } from "react";
import { formatKingRankCode, type AchievementTierId } from "@leaguerift/domain/achievements";
import { positionIcon, positionName } from "../../game-data";
import { RiftFoilGem } from "../achievements/components/RiftFoilGem";
import { RiotIdCopyIcon } from "../shared/RiotIdCopyIcon";
import type {
  ChampionUsageSummary,
  RoleSummary,
  SummonerIdentityCardViewModel,
} from "./summonerIdentity.types";
import "./SummonerIdentityCard.css";

/** 挂载在召唤师头像正下方的无边框铝箔成就宝石信息 */
export interface SummonerAchievementGemProps {
  tier: AchievementTierId;
  tierName: string;
  totalPoints: number;
  kingRank?: number | null;
  visible: boolean;
  onOpenAchievements?: () => void;
}

function SummonerCopyButton({ riotId }: { riotId: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1_000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(riotId)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };

  return <button
    type="button"
    className={`summoner-identity-copy-button${copied ? " copied" : ""}`}
    title={copied ? "已复制" : "复制召唤师 ID"}
    aria-label={copied ? "已复制召唤师 ID" : "复制召唤师 ID"}
    onClick={handleCopy}
  >
    <RiotIdCopyIcon copied={copied}/>
  </button>;
}

function SummonerRole({ role, label }: { role: RoleSummary; label: string }) {
  const icon = positionIcon(role.role);
  return <span className="summoner-identity-role" title={`${label}${positionName(role.role)} · ${role.games}场 · ${role.percentage}%`}>
    {icon && <img src={icon} alt="" loading="lazy" decoding="async"/>}
    <b>{label}</b>
    <span>{positionName(role.role)}</span>
    <strong>{role.percentage}%</strong>
  </span>;
}

function SummonerChampion({ champion }: { champion: ChampionUsageSummary }) {
  return <span
    className="summoner-identity-champion"
    title={`${champion.championName} · 最近 ${champion.games} 场 · 胜率 ${champion.winRate}%`}
  >
    <ChampionAssetImage id={champion.championId} alt={champion.championName} loading="lazy" decoding="async"/>
    <span>
      <strong>{champion.championName}</strong>
      <small>{champion.games}场 · {champion.winRate}%</small>
    </span>
  </span>;
}

function IdentitySkeleton({ className = "" }: { className?: string }) {
  return <span className={`summoner-identity-skeleton ${className}`.trim()} aria-hidden="true"/>;
}

export function SummonerIdentityCard({
  viewModel,
  achievementGem,
}: {
  viewModel: SummonerIdentityCardViewModel | null;
  achievementGem?: SummonerAchievementGemProps;
}) {
  if (!viewModel) {
    return <article className="rift-profile-card summoner-identity-card">
      <div className="rift-profile-avatar"><span>LG</span></div>
      <div className="rift-profile-copy summoner-identity-copy is-disconnected">
        <span>连接你的英雄联盟客户端</span>
      </div>
    </article>;
  }

  const { identity, persona, form, roles, champions, highlight, loading, partialLoading } = viewModel;
  const riotId = `${identity.gameName}${identity.tagLine ? `#${identity.tagLine}` : ""}`;
  const personaLabel = persona?.label ?? (loading ? "" : "风格形成中");
  const formLabel = form ? `${form.icon} ${form.label}` : loading ? "" : "近期样本不足";

  return <article className="rift-profile-card summoner-identity-card">
    <div className={`rift-profile-avatar${achievementGem?.visible ? " has-achievement-gem" : ""}`}>
      <div className="lr-summoner-avatar-ring">
        <ProfileAssetImage id={identity.profileIconId} alt="英雄联盟头像" loading="eager"/>
        {identity.summonerLevel > 0 && <i>{identity.summonerLevel}</i>}
      </div>
      {achievementGem?.visible && (() => {
        const kingCode = formatKingRankCode(achievementGem.kingRank);
        const label = `${achievementGem.tierName}${kingCode ? ` ${kingCode}` : ""}`;
        return (
          <button
            type="button"
            className="lr-summoner-gem-ornament"
            onClick={achievementGem.onOpenAchievements}
            title={`${label} · ${achievementGem.totalPoints.toLocaleString()} 成就点数 · 点击进入成就系统`}
            aria-label={`当前成就阶位${label}，点击进入成就系统`}
          >
            <RiftFoilGem tier={achievementGem.tier} size={34} interactive />
          </button>
        );
      })()}
    </div>
    <div className="rift-profile-copy summoner-identity-copy">
      <h2>
        <span>{identity.gameName}</span>
        <small>#{identity.tagLine || "-"}</small>
        <SummonerCopyButton riotId={riotId}/>
      </h2>
      <div className="summoner-identity-tags" aria-label="LeagueRift 身份与近期状态">
        {loading ? <IdentitySkeleton className="is-persona"/> : <span title={persona?.description}>{personaLabel}</span>}
        {loading ? <IdentitySkeleton className="is-form"/> : <span className={form?.key === "losing-streak" || form?.key === "cold" ? "is-negative" : ""}>{formLabel}</span>}
      </div>
      <div className="summoner-identity-roles" aria-label="最近二十场主要位置">
        {loading
          ? <IdentitySkeleton className="is-roles"/>
          : roles.primary
            ? <>
                <SummonerRole role={roles.primary} label="主"/>
                {roles.secondary && <>
                  <i aria-hidden="true">·</i>
                  <SummonerRole role={roles.secondary} label="次"/>
                </>}
              </>
            : <span className="summoner-identity-muted">位置样本不足</span>}
      </div>
      <div className="summoner-identity-champions" aria-label="最近常用英雄">
        {loading
          ? <IdentitySkeleton className="is-champions"/>
          : champions.length
            ? champions.map((champion) => <SummonerChampion key={champion.championId} champion={champion}/>)
            : <span className="summoner-identity-muted">暂无常用英雄</span>}
      </div>
      {loading
        ? <div className="summoner-identity-highlight"><IdentitySkeleton className="is-highlight"/></div>
        : highlight
          ? <div className={`summoner-identity-highlight${partialLoading ? " is-partial" : ""}`} title={highlight.tooltip}>
              <span aria-hidden="true">{highlight.icon}</span>
              <strong>{highlight.label}</strong>
              <b>{highlight.detail}</b>
            </div>
          : <div className="summoner-identity-highlight is-empty">
              <span aria-hidden="true">·</span>
              <strong>暂无高光数据</strong>
            </div>}
    </div>
  </article>;
}
