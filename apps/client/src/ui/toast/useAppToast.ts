import { useCallback, useEffect, useRef, useState } from "react";
import type { AppToastState } from "./AppToast";

export function useAppToast() {
  const [toast, setToast] = useState<AppToastState>();
  const recent = useRef(new Map<string, number>());
  const showToast = useCallback((message: string, options: Omit<AppToastState, "message"> = { kind: "info" }) => {
    if (!message.trim()) return;
    const key = `${options.kind}:${message}`;
    const now = Date.now();
    if (now - (recent.current.get(key) ?? -Infinity) < 5000) return;
    recent.current.forEach((at, entry) => { if (now - at >= 5000) recent.current.delete(entry); });
    recent.current.set(key, now);
    setToast({ message, ...options });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(undefined), toast.duration ?? 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);
  return { toast, showToast };
}
