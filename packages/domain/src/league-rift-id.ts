/** 保留原账号数字主体，仅迁移历史遗留的纯数字 LG 前缀。 */
export function normalizeLeagueRiftId(value: string): string {
  return value.replace(/^LG(?=\d+$)/, "LR");
}
