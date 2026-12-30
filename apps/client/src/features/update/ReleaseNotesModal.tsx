import { useAppSettings } from "../settings/settings.store";
import { useUpdateState } from "./update.store";
import packageJson from "../../../package.json";
import currentRelease from "./currentRelease.json";
import { ReleaseNotes } from "./ReleaseNotes";
import "./update.css";

export function ReleaseNotesModal({ onClose }: { onClose(): void }) {
  const state = useUpdateState();
  const settings = useAppSettings().updates;
  const currentVersion = state.currentVersion ?? packageJson.version;
  const installedNotes = settings.pendingVersion === currentVersion ? settings.pendingNotes : undefined;
  const bundledNotes = currentRelease.version === currentVersion ? currentRelease.notes : undefined;
  const notes = installedNotes || bundledNotes;
  return <div className="update-dialog-backdrop" role="dialog" aria-modal="true" aria-label="更新内容">
    <article className="update-dialog">
      <header><h2>当前版本内容 · v{currentVersion}</h2><button type="button" onClick={onClose} aria-label="关闭更新内容">×</button></header>
      <section className="update-notes update-current-notes">{notes
        ? <ReleaseNotes notes={notes} />
        : "此版本暂无本地更新内容记录。"}</section>
    </article>
  </div>;
}
