export type OngoingMatchHistorySource = "sgp" | "lcu";

export type OngoingMatchWinResult = "win" | "loss" | "remake" | "abort" | "na";

export type OngoingMatchHistoryTone = "win" | "loss" | "neutral";

export interface OngoingMatchHistoryItemVM {
  gameId: string;
  source: OngoingMatchHistorySource;

  queueId: number;
  queueName: string;
  gameMode: string;
  mapId: number;
  gameCreation: number;
  timeText: string;

  championId: number;
  championName: string;
  championIconUrl: string;

  winResult: OngoingMatchWinResult;
  resultText: string;
  tone: OngoingMatchHistoryTone;

  kills: number;
  deaths: number;
  assists: number;
  kdaText: string;

  participantPuuid: string;
  rawGame: unknown;
}

export interface OngoingPlayerMatchHistoryVM {
  items: OngoingMatchHistoryItemVM[];
  loading: boolean;
  error: string | null;
  showBorder: boolean;
  visibleCount: number;
  deepLoading?: boolean;
  deepError?: string;
}
