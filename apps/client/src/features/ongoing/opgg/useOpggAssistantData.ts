import { useEffect, useRef, useState } from "react";
import { getOpggChampionAssistant } from "../../../bridge";
import { isOpggRequestReady } from "./opggAssistantModel";
import { opggRequestKey } from "./opggRequestKey";
import type { OpggChampionAssistantVM, OpggRequestContext } from "./opggAssistant.types";

export function useOpggAssistantData(context: OpggRequestContext | undefined, enabled: boolean) {
  const identity = context ? `${opggRequestKey(context)}:${context.unsupportedReason ?? ""}` : "";
  const [debouncedContext, setDebouncedContext] = useState<OpggRequestContext>();
  const [result, setResult] = useState<{ data: OpggChampionAssistantVM; context: OpggRequestContext; key: string }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [retryNonce, setRetryNonce] = useState(0);
  const activeRequestKey = useRef("");
  const latestContext = useRef(context);
  latestContext.current = context;
  const currentKey = enabled && isOpggRequestReady(context) ? opggRequestKey(context) : "";
  // 立即失效旧请求键，包括在 500ms 防抖窗口期间。
  activeRequestKey.current = currentKey;

  useEffect(() => {
    setError(undefined);
    const timer = window.setTimeout(() => setDebouncedContext(latestContext.current), 500);
    return () => window.clearTimeout(timer);
  }, [identity]);

  const debouncedKey = isOpggRequestReady(debouncedContext) ? opggRequestKey(debouncedContext) : "";
  useEffect(() => {
    if (!enabled || !isOpggRequestReady(debouncedContext) || debouncedKey !== currentKey) {
      setLoading(false);
      return;
    }
    const request = debouncedContext;
    const key = debouncedKey;
    let disposed = false;
    setLoading(true);
    setError(undefined);
    void getOpggChampionAssistant(request).then((data) => {
      if (disposed || activeRequestKey.current !== key) return;
      setResult({ data, context: request, key });
    }).catch((reason: unknown) => {
      if (!disposed && activeRequestKey.current === key) setError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => {
      if (!disposed && activeRequestKey.current === key) setLoading(false);
    });
    return () => { disposed = true; };
  }, [debouncedKey, currentKey, enabled, retryNonce]);

  const transitioning = Boolean(currentKey && result?.key !== currentKey);
  // 旧数据仅作为带标记的短暂刷新过渡；请求失败时不得继续
  // 充当新英雄的推荐数据。
  const data = currentKey && result?.context.mode === context?.mode && !(transitioning && error) ? result?.data : undefined;
  return { data, displayedContext: data ? result?.context : context, loading: loading || (transitioning && !error), transitioning, error, readyToApply: Boolean(data && !transitioning && !loading), retry: () => setRetryNonce((value) => value + 1) };
}
