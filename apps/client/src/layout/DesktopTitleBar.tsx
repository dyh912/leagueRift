import { getCurrentWindow, type Window as TauriWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { LeagueRiftIcon } from "../ui/LeagueRiftIcon";

const isTauriRuntime = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function DesktopTitleBar({ variant }: { variant: "auth" | "app" }) {
  const windowRef = useRef<TauriWindow | undefined>(undefined);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime) return;

    const currentWindow = getCurrentWindow();
    windowRef.current = currentWindow;
    let disposed = false;
    let unlistenResized: (() => void) | undefined;

    const syncMaximized = async () => {
      try {
        const next = await currentWindow.isMaximized();
        if (!disposed) setMaximized(next);
      } catch {
        // 原生窗口暂不可用时保留安全默认值。
      }
    };

    void syncMaximized();
    void currentWindow.onResized(() => {
      void syncMaximized();
    }).then((unlisten) => {
      if (disposed) unlisten();
      else unlistenResized = unlisten;
    }).catch(() => undefined);

    return () => {
      disposed = true;
      unlistenResized?.();
      windowRef.current = undefined;
    };
  }, []);

  if (!isTauriRuntime) return null;

  const runWindowAction = (action: (currentWindow: TauriWindow) => Promise<void>) => {
    const currentWindow = windowRef.current;
    if (!currentWindow) return;
    void action(currentWindow).catch(() => undefined);
  };

  const toggleMaximize = async (currentWindow: TauriWindow) => {
    await currentWindow.toggleMaximize();
    try {
      setMaximized(await currentWindow.isMaximized());
    } catch {
      // 原生窗口状态稳定后，resize 监听器会重新同步最大化状态。
    }
  };

  return <div
    className={`desktop-titlebar desktop-titlebar--${variant}`}
    role="toolbar"
    aria-label="窗口控制"
  >
    <div
      className="desktop-titlebar__drag-region"
      data-tauri-drag-region
      onDoubleClick={() => runWindowAction(toggleMaximize)}
    />
    <div className="desktop-titlebar__controls">
      <button
        type="button"
        className="desktop-titlebar__control"
        aria-label="最小化"
        title="最小化"
        onClick={() => runWindowAction((currentWindow) => currentWindow.minimize())}
      >
        <LeagueRiftIcon name="window-minimize" size={14} strokeWidth={1.8} />
      </button>
      <button
        type="button"
        className="desktop-titlebar__control"
        aria-label={maximized ? "还原窗口" : "最大化"}
        title={maximized ? "还原窗口" : "最大化"}
        onClick={() => runWindowAction(toggleMaximize)}
      >
        <LeagueRiftIcon name={maximized ? "window-restore" : "window-maximize"} size={14} strokeWidth={1.65} />
      </button>
      <button
        type="button"
        className="desktop-titlebar__control desktop-titlebar__control--close"
        aria-label="关闭"
        title="关闭"
        onClick={() => runWindowAction((currentWindow) => currentWindow.close())}
      >
        <LeagueRiftIcon name="window-close" size={15} strokeWidth={1.8} />
      </button>
    </div>
  </div>;
}
