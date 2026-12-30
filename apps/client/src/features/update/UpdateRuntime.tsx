import { useEffect, useState } from "react";
import { useAppSettings } from "../settings/settings.store";
import { initializeUpdateService } from "./UpdateService";
import { UpdateDialog } from "./UpdateDialog";
import { getUpdateState, setUpdateState, useUpdateState } from "./update.store";
import { ReleaseNotesModal } from "./ReleaseNotesModal";
import { useAppToast } from "../../ui/toast/useAppToast";
import { AppToast } from "../../ui/toast/AppToast";
import { clearUpdateActivityCleanup, setUpdateActivityCleanup } from "./updateActivity";
import { stopUpdateTimers } from "./UpdateService";

export function UpdateRuntime({ desktop }: { desktop: boolean }) {
  const settings = useAppSettings();
  const update = useUpdateState();
  const { toast, showToast } = useAppToast();
  const [notesOpen, setNotesOpen] = useState(false);

  useEffect(() => {
    setUpdateActivityCleanup("update-timers", () => {
      stopUpdateTimers();
      return () => { void initializeUpdateService({ updaterAvailable: desktop, ...settings.updates }); };
    });
    return () => { clearUpdateActivityCleanup("update-timers"); stopUpdateTimers(); };
  }, [desktop, settings.updates.autoCheck, settings.updates.autoDownload]);

  useEffect(() => {
    if (!desktop || !update.updatedVersion || !getUpdateState().updatedVersion) return;
    showToast(`LeagueRift 已更新至 ${update.updatedVersion}`, { kind: "success", duration: 6000 });
    setUpdateState({ updatedVersion: undefined });
  }, [desktop, update.updatedVersion, showToast]);

  useEffect(() => {
    void initializeUpdateService({
      updaterAvailable: desktop,
      autoCheck: settings.updates.autoCheck,
      autoDownload: settings.updates.autoDownload,
    });
  }, [desktop, settings.updates.autoCheck, settings.updates.autoDownload]);

  return desktop ? <>
    <UpdateDialog />
    {toast ? <><AppToast {...toast} /><button className="update-success-notes" type="button" onClick={() => setNotesOpen(true)}>查看更新内容</button></> : null}
    {notesOpen ? <ReleaseNotesModal onClose={() => setNotesOpen(false)} /> : null}
  </> : null;
}
