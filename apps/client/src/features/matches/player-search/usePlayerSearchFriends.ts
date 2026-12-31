import { useEffect, useState } from "react";
import type { PlayerSearchFriends } from "@leaguerift/game-bridge";
import { getPlayerSearchFriends, subscribePlayerSearchFriends, supportsLocalPlayerSearch } from "../../../bridge/playerSearch";

type FriendsState = {
  data?: PlayerSearchFriends;
  loading: boolean;
  error?: string;
};

export function usePlayerSearchFriends(scope: string): FriendsState {
  const [state, setState] = useState<FriendsState>({ loading: supportsLocalPlayerSearch() });

  useEffect(() => {
    if (!supportsLocalPlayerSearch()) return;
    let disposed = false;
    let request = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function refresh(reset = false) {
      const generation = ++request;
      if (reset) setState({ loading: true });
      void getPlayerSearchFriends(scope).then((data) => {
        if (!disposed && generation === request) setState({ data, loading: false });
      }).catch((error: unknown) => {
        if (disposed || generation !== request) return;
        setState({ loading: false, error: error instanceof Error ? error.message : String(error) });
      });
    }

    const unsubscribe = subscribePlayerSearchFriends((reconnect) => {
      clearTimeout(timer);
      if (reconnect) refresh(true);
      else timer = setTimeout(refresh, 180);
    });
    refresh(true);
    const interval = setInterval(refresh, 60_000);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(interval);
      unsubscribe();
    };
  }, [scope]);

  return state;
}
