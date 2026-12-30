import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { respondDesktopCloseRequest } from "../../bridge";
import "./CloseStrategyDialog.css";

export function CloseStrategyDialog() {
  const [open, setOpen] = useState(false);
  const [responding, setResponding] = useState<"tray" | "quit" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const subscription = listen("leaguerift://close-request", () => {
      setResponding(null);
      setError("");
      setOpen(true);
    });
    return () => { void subscription.then((unsubscribe) => unsubscribe()); };
  }, []);

  async function respond(minimizeToTray: boolean) {
    const choice = minimizeToTray ? "tray" : "quit";
    setResponding(choice);
    setError("");
    try {
      await respondDesktopCloseRequest(minimizeToTray);
      setOpen(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : String(requestError));
    } finally {
      setResponding(null);
    }
  }

  if (!open) return null;

  return <div className="close-strategy-dialog-backdrop" role="dialog" aria-modal="true" aria-label="关闭 LeagueRift">
    <article className="close-strategy-dialog">
      <header>
        <h2>关闭 LeagueRift</h2>
      </header>
      <p>要最小化到系统托盘，还是完全退出 LeagueRift？</p>
      {error ? <small className="close-strategy-dialog-error">{error}</small> : null}
      <footer className="close-strategy-dialog-actions">
        <button
          type="button"
          onClick={() => void respond(true)}
          disabled={responding !== null}
        >
          最小化到托盘
        </button>
        <button
          type="button"
          className="close-strategy-dialog-quit"
          onClick={() => void respond(false)}
          disabled={responding !== null}
        >
          退出 LeagueRift
        </button>
      </footer>
    </article>
  </div>;
}
