import { getCurrentWindow } from "@tauri-apps/api/window";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { registerDesktopActivity } from "./DesktopPerformanceMonitor";

export function observeNativeWindowMinimized(onChange: (minimized: boolean) => void): () => void {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return () => {};

  const desktopWindow = getCurrentWindow();
  const unlisteners: UnlistenFn[] = [];
  const releaseActivity = registerDesktopActivity("activeSubscriptions");
  let active = true;
  let latestRequest = 0;

  const refresh = () => {
    const request = ++latestRequest;
    void desktopWindow.isMinimized()
      .then((minimized) => {
        if (active && request === latestRequest) onChange(minimized);
      })
      .catch(() => undefined);
  };
  const attach = (listener: Promise<UnlistenFn>) => {
    void listener.then((unlisten) => {
      if (active) unlisteners.push(unlisten);
      else unlisten();
    }).catch(() => undefined);
  };

  attach(desktopWindow.onResized(refresh));
  attach(desktopWindow.onFocusChanged(refresh));
  refresh();

  return () => {
    if (!active) return;
    active = false;
    latestRequest += 1;
    for (const unlisten of unlisteners) unlisten();
    releaseActivity();
  };
}
