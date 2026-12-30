export function showOrdinaryPerks(context: { gameMode?: string; mapId?: number; queueId?: number }, augmentIds: readonly number[]): boolean {
  if (context.gameMode?.toUpperCase() === "CHERRY" || context.mapId === 30 || [1700,1710].includes(context.queueId ?? 0)) return false;
  // 普通极地大乱斗保留接口返回的符文；仅在 KIWI/海克斯大乱斗等模式存在真实强化符文时
  // 由强化符文优先展示，单纯 mapId=12 绝不隐藏符文。
  return !augmentIds.some((id) => id > 0);
}
