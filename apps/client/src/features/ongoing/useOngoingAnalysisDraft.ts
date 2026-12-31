import { useCallback, useEffect, useRef, useState } from "react";
import type { CurrentGameSnapshot } from "@leaguerift/game-bridge";
import type { OngoingAnalysisSettings } from "./ongoingSettings";
import { OngoingGamePrefetchService } from "./OngoingGamePrefetchService";
import { effectiveOngoingSnapshot, liveGameTakesPriority, type OngoingAnalysisDraft } from "./analysisDraft";

export function useOngoingAnalysisDraft(live: CurrentGameSnapshot | undefined, phase: string | string[] | undefined, settings: OngoingAnalysisSettings) {
  const [draft, setDraft] = useState<OngoingAnalysisDraft>();
  // 独立服务实例与代次隔离：实时刷新绝不会将结果发布到模拟草稿中。
  const service = useRef(new OngoingGamePrefetchService());
  const phases = Array.isArray(phase) ? phase : [phase];
  const blocked = phases.some(liveGameTakesPriority) || liveGameTakesPriority(live?.phase);
  const exit = useCallback(() => { service.current.reset(); setDraft(undefined); }, []);
  const start = useCallback((next: OngoingAnalysisDraft) => {
    if (blocked) return false;
    service.current.reset();
    setDraft(next);
    return true;
  }, [blocked]);
  useEffect(() => { if (blocked) exit(); }, [blocked, exit]);
  useEffect(() => {
    if (!draft || blocked) return;
    let disposed = false;
    void service.current.hydrateDraftSnapshot(draft.snapshot, {
      settings,
      onSnapshot: (snapshot) => {
        if (!disposed) setDraft((current) => current?.createdAt === draft.createdAt ? { ...current, snapshot } : current);
      },
    });
    return () => { disposed = true; service.current.reset(); };
  }, [draft?.createdAt, settings, blocked]);
  useEffect(() => () => service.current.reset(), []);
  const activeDraft = blocked ? undefined : draft;
  const reloadPlayer = useCallback((puuid: string) => service.current.reloadPlayer(puuid), []);
  return { canStart: !blocked, reloadPlayer, draft: activeDraft, snapshot: effectiveOngoingSnapshot(live, activeDraft), start, exit };
}
