import { useEffect, useState } from "react";
import { getHeroRankingDiagnostics, getWeGameSessionStatus } from "../../bridge";
import type { HeroRankingDiagnostics, WeGameSessionStatus } from "./heroRanking.types";

export function useHeroRankingDiagnostics() {
  const [state, setState] = useState<{ session?: WeGameSessionStatus; ranking?: HeroRankingDiagnostics; failed: boolean }>({ failed: false });
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const [session, ranking] = await Promise.all([getWeGameSessionStatus(), getHeroRankingDiagnostics()]);
        if (!disposed) setState({ session, ranking, failed: false });
      } catch { if (!disposed) setState({ failed: true }); }
      if (!disposed) timer = setTimeout(() => void refresh(), 5_000);
    };
    void refresh();
    return () => { disposed = true; clearTimeout(timer); };
  }, []);
  return state;
}
