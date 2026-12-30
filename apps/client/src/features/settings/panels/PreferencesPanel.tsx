import { useRef, useState } from "react";
import { exportPreferences, maxBackupBytes, resetPreferences, restorePreferences } from "../preferencesBackup";
import { getAppSettings, replaceAppSettings } from "../settings.store";
import { SettingsActionRow, SettingsSection } from "../SettingsControls";

export function PreferencesPanel({ onNotice }: { onNotice: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  function download() {
    setError("");
    const blob = new Blob([JSON.stringify(exportPreferences(getAppSettings()), null, 2)], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "LeagueRift-偏好-" + new Date().toISOString().slice(0, 10) + ".json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }
  async function restore(file: File) {
    setBusy(true);
    setError("");
    try {
      if (file.size > maxBackupBytes) throw new Error("文件超过 32 KB，请选择偏好备份。");
      const text = await file.text();
      if (!input.current) return;
      const next = restorePreferences(text, getAppSettings());
      if (!window.confirm("从「" + file.name + "」恢复外观、窗口、更新、对局、战绩、性能与声音偏好？将覆盖当前值。")) return;
      replaceAppSettings(next);
      onNotice("已恢复本机偏好");
    } catch (err) {
      setError(err instanceof SyntaxError ? "无法解析文件，请选择有效的 JSON 备份。" : String(err instanceof Error ? err.message : err));
    } finally { setBusy(false); }
  }
  return <SettingsSection title="本机偏好" description="只处理外观、窗口、更新、对局分析、战绩、性能与声音偏好。账号、设备、玩家标签、自动应用和隐私设置保持不变。">
    <SettingsActionRow title="导出偏好" description="保存为 JSON 文件，不含账号、密钥或服务器地址。"
      actions={<button type="button" className="settings-secondary-button" onClick={download}>导出文件</button>}/>
    <SettingsActionRow title="导入偏好" description="文件只在本机验证，确认后立即应用。" actions={<>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ""; if (file) void restore(file);
      }}/>
      <button type="button" className="settings-secondary-button" disabled={busy} onClick={() => input.current?.click()}>选择文件</button>
    </>}/>
    {error && <p className="settings-import-error" role="alert">{error}</p>}
    <SettingsActionRow title="重置本机偏好" description="仅重置上述偏好，不会删除战绩、录音或账号。" actions={
      <button type="button" className="settings-danger-button" disabled={busy} onClick={() => {
        if (!window.confirm("恢复可备份偏好的默认值？未导出的修改将丢失。")) return;
        setError(""); replaceAppSettings(resetPreferences(getAppSettings())); onNotice("已恢复默认偏好");
      }}>恢复默认</button>}/>
  </SettingsSection>;
}
