import type {
  DraftActionRecord,
  DraftMode,
  DraftSide,
  SeriesType,
  TournamentDraftSession,
  TournamentGameType,
} from "./tournament-series.ts";
export class DraftRuleError extends Error {}

export function seriesGameLimit(seriesType: SeriesType): number {
  return Number(seriesType.slice(2));
}

export function seriesWinsRequired(seriesType: SeriesType): number {
  return Math.floor(seriesGameLimit(seriesType) / 2) + 1;
}

export function draftBanCount(mode: DraftMode): number {
  return mode === "SOLO_APP_BP" ? 3 : mode === "FIVE_V_FIVE_GLOBAL_BP" ? 5 : 0;
}

export function draftPickCount(type: TournamentGameType): number {
  return type === "SOLO" ? 2 : 10;
}

export function draftUsesServerRules(mode: DraftMode): boolean {
  return mode === "SOLO_NO_BAN" || mode === "SOLO_APP_BP" || mode === "FIVE_V_FIVE_GLOBAL_BP";
}

export function createDraftSessionState(input: {
  id: string;
  seriesId: string;
  gameId: string;
  gameNo: number;
  mode: DraftMode;
  inheritedDisabledChampionIds: number[];
  allowMirrorPick: boolean;
  banCountPerSide?: 1 | 3 | 5;
  now: number;
}): TournamentDraftSession {
  const phase = input.mode === "SOLO_NO_BAN" ? "PICK" : input.mode === "FIVE_V_FIVE_NATIVE_BP" ? "WAITING" : "BAN";
  return {
    id: input.id,
    seriesId: input.seriesId,
    gameId: input.gameId,
    gameNo: input.gameNo,
    mode: input.mode,
    phase,
    currentTurn: 0,
    currentSide: "BLUE",
    banCountPerSide: input.mode === "SOLO_APP_BP" ? input.banCountPerSide ?? 3 : draftBanCount(input.mode),
    bans: [],
    picks: [],
    inheritedDisabledChampionIds: [...new Set(input.inheritedDisabledChampionIds)].sort((a, b) => a - b),
    currentDisabledChampionIds: [...new Set(input.inheritedDisabledChampionIds)].sort((a, b) => a - b),
    globalBpCommitState: input.mode === "FIVE_V_FIVE_GLOBAL_BP" ? "STAGED" : "NOT_APPLICABLE",
    allowMirrorPick: input.allowMirrorPick,
    startedAt: input.now,
    updatedAt: input.now,
  };
}

export function validateDraftAction(
  session: TournamentDraftSession,
  actionType: "BAN" | "PICK",
  side: DraftSide,
  championId: number,
): void {
  if (!draftUsesServerRules(session.mode)) {
    throw new DraftRuleError("原生客户端 BP 由 League Client 负责，LeagueRift 只读取镜像");
  }
  if (!Number.isInteger(championId) || championId <= 0) {
    throw new DraftRuleError("championId must be a positive integer");
  }
  if (session.currentSide !== side) {
    throw new DraftRuleError(`当前应由${session.currentSide === "BLUE" ? "蓝方" : "红方"}操作`);
  }
  if (actionType === "BAN" && session.phase !== "BAN") {
    throw new DraftRuleError("当前不是 Ban 阶段");
  }
  if (actionType === "PICK" && session.phase !== "PICK") {
    throw new DraftRuleError("当前不是 Pick 阶段");
  }
  if (session.inheritedDisabledChampionIds.includes(championId)) {
    throw new DraftRuleError("该英雄已被全局 BP 禁用");
  }
  if (session.bans.some((entry) => entry.championId === championId)) {
    throw new DraftRuleError("该英雄已被本局 Ban");
  }
  if (!session.allowMirrorPick && session.picks.some((entry) => entry.championId === championId)) {
    throw new DraftRuleError("该英雄已被本局选择");
  }
  if (actionType === "BAN" && session.bans.some((entry) => entry.championId === championId)) {
    throw new DraftRuleError("该英雄已被本局 Ban");
  }
}

export function applyDraftAction(
  session: TournamentDraftSession,
  action: DraftActionRecord,
  now: number,
): void {
  validateDraftAction(session, action.actionType, action.side, action.championId);
  if (action.actionType === "BAN") session.bans.push(action);
  else session.picks.push({ championId: action.championId, side: action.side, pickOrder: action.order });
  session.currentTurn = action.order;
  session.currentSide = session.currentSide === "BLUE" ? "RED" : "BLUE";
  session.currentDisabledChampionIds = disabledChampionIds(session);
  advanceDraftPhase(session);
  session.updatedAt = now;
}

export function disabledChampionIds(session: TournamentDraftSession): number[] {
  return [...new Set([
    ...session.inheritedDisabledChampionIds,
    ...session.bans.map((entry) => entry.championId),
    ...(session.allowMirrorPick ? [] : session.picks.map((entry) => entry.championId)),
  ])].sort((a, b) => a - b);
}

export function advanceDraftPhase(session: TournamentDraftSession): void {
  if (session.phase === "BAN" && session.bans.length + (session.skippedBanTurns?.length ?? 0) >= session.banCountPerSide * 2) {
    session.phase = "PICK";
    session.currentSide = "BLUE";
    return;
  }
  if (session.phase === "PICK" && session.picks.length >= draftPickCount(
    session.mode === "SOLO_NO_BAN" || session.mode === "SOLO_APP_BP" ? "SOLO" : "FIVE_V_FIVE",
  )) {
    session.phase = session.mode === "FIVE_V_FIVE_GLOBAL_BP" ? "ASSIGN" : "COMPLETE";
    session.currentSide = "BLUE";
    if (session.phase === "COMPLETE") session.completedAt = Date.now();
  }
}

export function assignDraftPick(
  session: TournamentDraftSession,
  championId: number,
  playerId: string,
  side: DraftSide,
): void {
  if (session.phase !== "ASSIGN") throw new DraftRuleError("当前不是阵容确认阶段");
  const pick = session.picks.find((entry) => entry.championId === championId && entry.side === side);
  if (!pick) throw new DraftRuleError("该英雄不在当前阵容中");
  if (session.picks.some((entry) => entry.assignedPlayerId === playerId)) {
    throw new DraftRuleError("该玩家已经分配英雄");
  }
  pick.assignedPlayerId = playerId;
  if (session.picks.every((entry) => entry.assignedPlayerId)) {
    session.phase = "COMPLETE";
    session.completedAt = Date.now();
  }
}

export function isDraftComplete(session: TournamentDraftSession): boolean {
  return session.phase === "COMPLETE" && (
    session.mode !== "FIVE_V_FIVE_GLOBAL_BP" || session.picks.every((entry) => Boolean(entry.assignedPlayerId))
  );
}

export function validateSeriesChampionPool(seriesUsedChampionIds: number[], session: TournamentDraftSession): void {
  const used = new Set(seriesUsedChampionIds);
  for (const championId of session.picks.map((entry) => entry.championId)) {
    if (used.has(championId)) throw new DraftRuleError("当前阵容包含系列赛已使用英雄");
  }
}
