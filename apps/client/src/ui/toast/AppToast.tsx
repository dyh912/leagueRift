import "./AppToast.css";

export type AppToastKind = "success" | "error" | "warning" | "info";
export type AppToastState = { message: string; kind: AppToastKind; duration?: number; onClick?: () => void };
export function AppToast({ message, kind, onClick }: AppToastState) {
  return <div className={`app-toast toast show ${kind}`} role="status" aria-live="polite">
    {onClick ? <button type="button" onClick={onClick} style={{ color: "inherit", font: "inherit", background: "none", border: 0, padding: 0, cursor: "pointer" }}>{message}</button> : message}
  </div>;
}
