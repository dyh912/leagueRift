export function rankHistoryErrorText(error: string): string {
  switch (error) {
    case "WEGAME_AUTH_REQUIRED": return "WeGame 历史段位尚未授权，旧赛季记录暂不可用。";
    case "WEGAME_VERIFICATION_REQUIRED": return "WeGame 需要验证，请在 WeGame 完成验证后重试。";
    case "RANK_HISTORY_PRIVATE": return "WeGame 历史段位查询权限已关闭。";
    case "RANK_HISTORY_PLATFORM_UNSUPPORTED": return "该区服暂未接入历史段位数据源。";
    case "RANK_HISTORY_PLAYER_NOT_FOUND": return "历史数据源未找到该区服的目标账号。";
    default: return "历史段位刷新失败，已保留可用记录。";
  }
}
