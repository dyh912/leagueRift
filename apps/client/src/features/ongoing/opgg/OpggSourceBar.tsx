import type { OpggDataMeta } from "./opggAssistant.types";
import { opggRegionOptions, opggTierOptions } from "../ongoingSettings";

const regionLabels: Record<string, string> = {
  global: "Global",
  kr: "KR",
  na: "NA",
  euw: "EUW",
  eune: "EUNE",
  br: "BR",
  jp: "JP",
  oce: "OCE",
  ...Object.fromEntries(opggRegionOptions.map((option) => [option.id, option.label])),
};

function freshnessLabel(meta: OpggDataMeta) {
  if (meta.developmentFixture) return "开发 Fixture · 数据源 OP.GG（抓取样本）";
  if (meta.freshness === "stale-cache") return "OP.GG 暂时不可用 · 显示旧缓存";
  if (meta.freshness === "cache") return "数据源 OP.GG · 本地缓存";
  return "数据源 OP.GG";
}

export function OpggSourceBar({ meta }: { meta: OpggDataMeta }) {
  const ageMinutes = Math.max(0, Math.round((Date.now() - meta.fetchedAt) / 60_000));
  return <div className={`opgg-assistant-source-bar${meta.freshness === "stale-cache" ? " is-stale" : ""}`}>
    <span>{freshnessLabel(meta)}</span>
    <span>{meta.version === "source-unversioned" ? "数据源未提供版本" : `版本 ${meta.version}`}</span>
    {meta.mode !== "hextech_aram" && <span>{regionLabels[meta.region] ?? meta.region}</span>}
    {meta.mode !== "hextech_aram" && meta.mode !== "arena" && <span>{meta.tier === "all" ? "全部段位" : opggTierOptions.find((option) => option.id === meta.tier)?.label ?? meta.tier}</span>}
    <span>{ageMinutes ? `${ageMinutes} 分钟前更新` : "刚刚更新"}</span>
  </div>;
}
