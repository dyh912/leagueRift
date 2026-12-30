export type UpdateStatus =
  | "idle"
  | "checking"
  | "upToDate"
  | "available"
  | "downloading"
  | "downloaded"
  | "installing"
  | "error";

export type UpdateErrorCode =
  | "CHECK_FAILED"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE"
  | "NO_UPDATE"
  | "DOWNLOAD_FAILED"
  | "SIGNATURE_INVALID"
  | "INSTALL_FAILED"
  | "OFFLINE"
  | "UPDATE_IN_PROGRESS";

export interface UpdateError {
  code: UpdateErrorCode;
  message: string;
}

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number;
  progress: number;
}

export interface UpdateMetadata {
  version: string;
  currentVersion: string;
  notes: string;
  publishedAt?: string;
  totalBytes?: number;
}

export interface UpdateState {
  updaterAvailable: boolean;
  status: UpdateStatus;
  currentVersion?: string;
  update?: UpdateMetadata;
  download?: UpdateDownloadProgress;
  error?: UpdateError;
  lastCheckedAt?: string;
  dialogDismissed: boolean;
  updatedVersion?: string;
}
