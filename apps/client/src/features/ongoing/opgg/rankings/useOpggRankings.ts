import { useEffect, useState } from "react";
import { getOpggRankings } from "../../../../bridge";
import type { OpggRankings, OpggRankingsRequest } from "../opggAssistant.types";

export function useOpggRankings({ mode, region, tier, version }: OpggRankingsRequest) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: OpggRankings; error?: string }>();
  const key = `${mode}:${region}:${tier}:${version ?? "latest"}:${attempt}`;

  useEffect(() => {
    let disposed = false;
    const timer = window.setTimeout(() => {
      void getOpggRankings({ mode, region, tier, version }).then((data) => {
        if (!disposed) setResult({ key, data });
      }, (reason: unknown) => {
        if (!disposed) setResult({ key, error: reason instanceof Error ? reason.message : String(reason) });
      });
    }, 250);
    return () => { disposed = true; window.clearTimeout(timer); };
  }, [key, mode, region, tier, version]);

  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    loading: result?.key !== key,
    retry: () => setAttempt((value) => value + 1),
  };
}
