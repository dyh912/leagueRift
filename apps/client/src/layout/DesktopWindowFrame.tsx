import type { ReactNode } from "react";
import { DesktopTitleBar } from "./DesktopTitleBar";
import "./DesktopTitleBar.css";

export type DesktopWindowFrameVariant = "auth" | "app";

export function DesktopWindowFrame({
  children,
  variant,
}: {
  children: ReactNode;
  variant: DesktopWindowFrameVariant;
}) {
  return <div className={`desktop-window-frame desktop-window-frame--${variant}`}>
    <DesktopTitleBar variant={variant} />
    <div className={`desktop-window-frame__content desktop-window-frame__content--${variant}`}>
      {children}
    </div>
  </div>;
}
