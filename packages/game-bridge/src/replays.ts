export type ReplayState = "checking" | "download" | "downloading" | "watch" | "incompatible" | "unavailable" | "error";
export interface ReplayMetadata {
  gameId: string;
  state: ReplayState;
  /** 客户端上报的真实百分比，绝不使用估算动画进度。 */
  downloadProgress?: number;
  reason?: string;
  rawState?: string;
}
export interface ReplayConfiguration {
  gameVersion?: string;
  isReplaysEnabled: boolean;
  isPlayingGame?: boolean;
  isPlayingReplay?: boolean;
  isReplaysForMatchHistoryEnabled?: boolean;
  platformId?: string;
  reason?: string;
}
export interface ReplayMatchRequest {
  gameId: string;
  platformId?: string;
  gameVersion: string;
  gameType: string;
  queueId: number;
  gameEnd: number;
}
