import { useEffect, useRef, useState } from "react";
import type { FriendRankingEntry } from "@leaguerift/game-bridge";
import { cancelPlayerSearch, queryPlayerSearch } from "../../../bridge/playerSearch";
import { currentSearchRegion, parsePlayerSearchInput, searchPlayerKey } from "./searchModel";

export function usePlayerSearchRequest(scope: string, enabled: boolean) {
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState({ scope, region: currentSearchRegion });
  const [results, setResults] = useState<FriendRankingEntry[]>([]);
  const [progress, setProgress] = useState<{ completed: number; total: number }>();
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const activeRequest = useRef<string | undefined>(undefined);
  const region = selection.scope === scope ? selection.region : currentSearchRegion;
  const input = parsePlayerSearchInput(query);

  function cancelActive() {
    if (!activeRequest.current) return;
    const requestId = activeRequest.current;
    activeRequest.current = undefined;
    cancelPlayerSearch(requestId);
  }

  useEffect(() => {
    cancelActive();
    setResults([]);
    setProgress(undefined);
    setSearching(false);
    setSearched(false);
    setError("");
    setNotice("");
    return cancelActive;
  }, [scope]);

  useEffect(() => {
    if (!enabled && activeRequest.current) {
      cancelActive();
      setSearching(false);
      setProgress(undefined);
    }
  }, [enabled]);

  function clearResults() {
    cancelActive();
    setResults([]);
    setProgress(undefined);
    setSearching(false);
    setSearched(false);
    setError("");
    setNotice("");
  }

  function editQuery(next: string) {
    clearResults();
    setQuery(next);
  }

  function chooseRegion(next: string) {
    clearResults();
    setSelection({ scope, region: next });
  }

  function stop() {
    cancelActive();
    setSearching(false);
    setProgress(undefined);
    setNotice("搜索已取消");
  }

  async function submit() {
    if (!enabled || activeRequest.current || input.kind === "empty" || input.kind === "invalid") return;
    const requestId = crypto.randomUUID();
    activeRequest.current = requestId;
    setSearching(true);
    setSearched(true);
    setResults([]);
    setProgress(undefined);
    setError("");
    setNotice("");
    try {
      const response = await queryPlayerSearch(requestId, input.query, region, (next) => {
        if (activeRequest.current !== requestId) return;
        setProgress({ completed: next.completed, total: next.total });
        setResults((existing) => {
          const merged = new Map(existing.map((profile) => [searchPlayerKey(profile), profile]));
          next.results.forEach((profile) => merged.set(searchPlayerKey(profile), profile));
          return [...merged.values()];
        });
      });
      if (activeRequest.current === requestId) {
        setResults(response.results);
        setNotice(response.notice ?? "");
      }
    } catch (failure) {
      if (activeRequest.current === requestId) {
        setError(failure instanceof Error ? failure.message : String(failure));
      }
    } finally {
      if (activeRequest.current === requestId) {
        activeRequest.current = undefined;
        setSearching(false);
        setProgress(undefined);
      }
    }
  }

  return { query, input, region, results, progress, searching, searched, error, notice, editQuery, chooseRegion, submit, stop };
}
