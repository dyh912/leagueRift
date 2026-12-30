import { opggRegionOptions, opggTierOptions } from "../ongoingSettings";
import type { OpggMetadataDto } from "./opggAssistant.types";

/** 源站元数据与 LeagueRift 支持的兼容 ID 列表保持隔离。 */
export function normalizeOpggMetadata(metadata?: OpggMetadataDto) {
  const versions = [...new Set((metadata?.versions ?? []).filter((version) => typeof version === "string" && /^[\w.-]+$/.test(version)))];
  const sourceTiers = new Set(metadata?.tiers ?? []);
  const sourceRegions = new Set(metadata?.supportedRegions ?? []);
  return {
    versions,
    tiers: sourceTiers.size ? opggTierOptions.filter((option) => sourceTiers.has(option.id)) : opggTierOptions,
    regions: sourceRegions.size ? opggRegionOptions.filter((option) => sourceRegions.has(option.id)) : opggRegionOptions,
    tierOrigin: sourceTiers.size ? "source" : "compatibility",
  };
}
