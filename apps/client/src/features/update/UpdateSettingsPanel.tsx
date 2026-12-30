import { useState } from "react";
import packageJson from "../../../package.json";
import { useAppSettings, updateAppSettingsSection } from "../settings/settings.store";
import { SettingsRow, SettingsSection, SettingsToggle } from "../settings/SettingsControls";
import { checkUpdate, downloadUpdate, installUpdate } from "./UpdateService";
import { useUpdateState } from "./update.store";
import type { UpdateState } from "./update.types";
import { UpdateProgress } from "./UpdateProgress";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import "./UpdateSettingsPanel.css";

function updateAction(state: UpdateState) {
  switch (state.status) {
    case "checking": return { label: "检查中…", run: checkUpdate, busy: true };
    case "available": return { label: state.error ? "重新下载" : "下载更新", run: downloadUpdate };
    case "downloading": return { label: "下载中…", run: downloadUpdate, busy: true };
    case "downloaded": return { label: "立即更新并重启", run: installUpdate };
    case "installing": return { label: "更新中…", run: installUpdate, busy: true };
    case "error": return { label: "重新检查", run: checkUpdate };
    default: return { label: "检查更新", run: checkUpdate };
  }
}

function updateDescription(state: UpdateState, currentVersion: string): string {
  if (!state.updaterAvailable) return "应用更新仅在桌面端可用。";
  if (state.error) return state.error.message;
  switch (state.status) {
    case "checking": return "正在检查是否有新版本。";
    case "upToDate": return `v${currentVersion} · 暂无可用更新`;
    case "available": return `发现新版本 v${state.update?.version}，可下载更新。`;
    case "downloading": return `正在下载 v${state.update?.version}，你可以继续使用应用。`;
    case "downloaded": return `v${state.update?.version} 已下载，确认后更新并重启。`;
    case "installing": return "正在准备安装，应用即将重新启动。";
    default: return `当前版本 v${currentVersion}`;
  }
}

export function UpdateSettingsPanel() {
  const settings = useAppSettings();
  const update = useUpdateState();
  const [notesOpen, setNotesOpen] = useState(false);
  const currentVersion = update.currentVersion ?? packageJson.version;
  const action = updateAction(update);

  return <div className="update-settings-panel">
    <SettingsSection title="应用更新">
      <SettingsRow title="自动检查更新" description="周期性检查是否有新版本">
        <SettingsToggle checked={settings.updates.autoCheck}
          onChange={(checked) => updateAppSettingsSection("updates", { autoCheck: checked })}
          label="切换自动检查更新" />
      </SettingsRow>
      <SettingsRow title="自动下载更新" description="发现新版本后自动下载，安装前由你确认">
        <SettingsToggle checked={settings.updates.autoDownload}
          onChange={(checked) => updateAppSettingsSection("updates", { autoDownload: checked })}
          label="切换自动下载更新" />
      </SettingsRow>
      <SettingsRow title="检查更新" description={<span
        className={update.error ? "update-settings-message error" : "update-settings-message"}
        role="status"
      >{updateDescription(update, currentVersion)}</span>}>
        <div className="update-settings-actions">
          <button type="button" className="update-settings-button primary"
            disabled={!update.updaterAvailable || action.busy}
            onClick={() => void action.run()}
          >{action.label}</button>
          <button type="button" className="update-settings-button"
            onClick={() => setNotesOpen(true)}
          >当前版本内容</button>
        </div>
      </SettingsRow>
      {update.status === "downloading" && update.download ? <div className="update-settings-progress">
        <UpdateProgress download={update.download} />
      </div> : null}
    </SettingsSection>
    {notesOpen ? <ReleaseNotesModal onClose={() => setNotesOpen(false)} /> : null}
  </div>;
}
