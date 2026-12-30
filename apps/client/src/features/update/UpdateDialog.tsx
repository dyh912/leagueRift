import packageJson from "../../../package.json";
import {
  dismissUpdateDialog,
  downloadUpdate,
  installUpdate,
  checkUpdate,
} from "./UpdateService";
import { useUpdateState } from "./update.store";
import { UpdateProgress } from "./UpdateProgress";
import { ReleaseNotes } from "./ReleaseNotes";
import "./update.css";

export function UpdateDialog() {
  const update = useUpdateState();
  if (!["available", "downloading", "downloaded", "installing", "error"].includes(update.status)) return null;
  if (update.dialogDismissed) return null;

  const metadata = update.update;
  const currentVersion = update.currentVersion ?? packageJson.version;
  const downloading = update.status === "downloading";
  const downloaded = update.status === "downloaded";
  const installing = update.status === "installing";

  return <div className="update-dialog-backdrop" role="dialog" aria-modal="true" aria-label="LeagueRift 更新">
    <article className="update-dialog">
      <header>
        <h2>{installing ? "正在准备更新..." : downloaded ? "更新准备完成" : downloading ? `正在下载 LeagueRift ${metadata?.version}` : update.status === "error" ? "更新未完成" : "LeagueRift 有新版本"}</h2>
        <button type="button" disabled={installing} onClick={dismissUpdateDialog} aria-label="稍后更新">×</button>
      </header>
      <div className="update-dialog-versions">
        {metadata ? <strong>v{metadata.version}</strong> : null}
        <span>当前版本 v{currentVersion}</span>
      </div>
      {metadata?.notes ? <section className="update-notes" aria-label="更新内容"><strong>更新内容</strong><ReleaseNotes notes={metadata.notes} /></section> : null}
      {downloaded ? <p>LeagueRift {metadata?.version} 已下载并验证。</p> : null}
      {installing ? <p>LeagueRift 即将重新启动</p> : null}
      {downloading && update.download ? <UpdateProgress download={update.download} /> : null}
      {update.error ? <p className="update-error">{update.error.message}</p> : null}
      <footer className="update-inline-actions">
        {update.status === "available" ? <>
          <button type="button" onClick={dismissUpdateDialog}>稍后更新</button>
          <button type="button" className="primary-button" onClick={() => void downloadUpdate()}>{update.error?.code === "DOWNLOAD_FAILED" ? "重新下载" : "下载更新"}</button>
        </> : null}
        {downloading ? <button type="button" onClick={dismissUpdateDialog}>后台下载</button> : null}
        {downloaded ? <>
          <button type="button" onClick={dismissUpdateDialog}>稍后</button>
          <button type="button" className="primary-button" onClick={() => void installUpdate()}>立即更新并重启</button>
        </> : null}
        {update.status === "error" ? <>
          <button type="button" onClick={dismissUpdateDialog}>稍后</button>
          <button type="button" onClick={() => void checkUpdate()}>重新检查</button>
        </> : null}
      </footer>
    </article>
  </div>;
}
