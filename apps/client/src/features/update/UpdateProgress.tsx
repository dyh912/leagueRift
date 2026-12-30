import type { UpdateDownloadProgress } from "./update.types";

export function formatBytes(bytes: number): string {
  return `${(Math.max(0, bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

export function downloadProgressText(download: UpdateDownloadProgress): string {
  return download.totalBytes > 0
    ? `${download.progress}% · ${formatBytes(download.downloadedBytes)} / ${formatBytes(download.totalBytes)}`
    : `正在下载更新... 已下载 ${formatBytes(download.downloadedBytes)}`;
}

export function UpdateProgress({ download }: { download: UpdateDownloadProgress }) {
  const known = download.totalBytes > 0;
  return <>
    <div className={`update-progress${known ? "" : " update-progress-unknown"}`} role="progressbar"
      aria-valuemin={0} aria-valuemax={known ? 100 : undefined} aria-valuenow={known ? download.progress : undefined}
      aria-label="更新下载进度"><span style={{ width: known ? `${download.progress}%` : "30%" }} /></div>
    <p className="update-progress-copy">{downloadProgressText(download)}</p>
  </>;
}
