import type { OpggChampionAssistantRequest, OpggChampionAssistantVM } from "./opggAssistant.types";

/** 浏览器纯前端预览无本机桥接时提示使用桌面端获取实时 OP.GG 数据。 */
export function getOpggAssistantFixture(_request: OpggChampionAssistantRequest): OpggChampionAssistantVM {
  void _request;
  throw new Error("OP.GG 实时英雄攻略与符文出装请在 LeagueRift Windows 桌面端中使用。");
}
