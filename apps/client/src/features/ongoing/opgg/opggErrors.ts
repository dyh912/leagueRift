export function opggDataError(message: string): string {
  if (/OPGG_POSITION_NO_SAMPLE/.test(message)) return "当前位置暂无足够样本";
  if (/OPGG_NO_SAMPLE/.test(message)) return "当前英雄暂无足够样本";
  if (/OPGG_SCHEMA|schema|decode|response invalid|has no data/i.test(message)) return "OP.GG 数据格式已改变";
  if (/HTTP/.test(message)) return "OP.GG 服务返回 HTTP 错误";
  if (/request failed|network|timeout|connect/i.test(message)) return "OP.GG 网络连接失败";
  return "OP.GG 数据暂时不可用";
}
