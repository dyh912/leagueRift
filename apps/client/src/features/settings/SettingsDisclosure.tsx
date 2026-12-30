import { useState, type ReactNode } from "react";

export function SettingsDisclosure({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return <details className="settings-disclosure" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><span><strong>{title}</strong><small>{hint}</small></span><i aria-hidden="true">⌄</i></summary>
    {expanded && <div className="settings-disclosure-body settings-fold-content">{children}</div>}
  </details>;
}
