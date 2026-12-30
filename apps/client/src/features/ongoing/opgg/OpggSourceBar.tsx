import type { OpggChampionAssistantVM } from "./opggAssistant.types";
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

function freshnessLabel(data?: OpggChampionAssistantVM) {
  if (!data) return "数据源 OP.GG · 等待数据";
  if (data.meta.developmentFixture) return "开发 Fixture · 数据源 OP.GG（抓取样本）";
  if (data.meta.freshness === "stale-cache") return `OP.GG 暂时不可用 · 显示 ${Math.max(1, Math.round((Date.now() - data.meta.fetchedAt) / 60_000))} 分钟前缓存`;
  if (data.meta.freshness === "cache") return "数据源 OP.GG · 本地缓存";
  return "数据源 OP.GG";
}

export function OpggSourceBar({ data }: { data?: OpggChampionAssistantVM }) {
  const ageMinutes = data ? Math.max(0, Math.round((Date.now() - data.meta.fetchedAt) / 60_000)) : undefined;
  return <div className={`opgg-assistant-source-bar${data?.meta.freshness === "stale-cache" ? " is-stale" : ""}`}>
    <span>{freshnessLabel(data)}</span>
    {data && <><span>{data.meta.version === "source-unversioned" ? "数据源未提供版本" : `版本 ${data.meta.version}`}</span>{data.meta.mode !== "hextech_aram" && <><span>{regionLabels[data.meta.region] ?? data.meta.region}</span><span>{data.meta.tier === "all" ? "全部段位" : opggTierOptions.find((option) => option.id === data.meta.tier)?.label ?? data.meta.tier}</span></>}<span>{ageMinutes ? `${ageMinutes} 分钟前更新` : "刚刚更新"}</span></>}
  </div>;
}
