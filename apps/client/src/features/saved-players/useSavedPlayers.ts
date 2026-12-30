import { useEffect, useState } from "react";
import {
  getSavedPlayersRevision,
  listSavedPlayers,
  subscribeSavedPlayers,
  type SavedPlayerRecord,
} from "./savedPlayersApi";

function isValidPuuid(value: string | undefined): value is string {
  return Boolean(value && value.trim() && !value.startsWith("unknown-"));
}

export function useSavedPlayerMap(
  selfPuuid: string | undefined,
  targetPuuids: readonly string[],
): Record<string, SavedPlayerRecord> {
  const [records, setRecords] = useState<Record<string, SavedPlayerRecord>>({});
  const [revision, setRevision] = useState(getSavedPlayersRevision);

  useEffect(() => subscribeSavedPlayers(() => setRevision(getSavedPlayersRevision())), []);

  const normalizedTargets = [...new Set(targetPuuids.filter(isValidPuuid))].sort();
  const queryKey = `${selfPuuid ?? ""}|${normalizedTargets.join(",")}|${revision}`;

  useEffect(() => {
    if (!isValidPuuid(selfPuuid) || !normalizedTargets.length) {
      setRecords({});
      return;
    }
    let cancelled = false;
    void listSavedPlayers({ selfPuuid, targetPuuids: normalizedTargets, limit: 64 })
      .then((list) => {
        if (cancelled) return;
        const map: Record<string, SavedPlayerRecord> = {};
        for (const item of list) map[item.targetPuuid] = item;
        setRecords(map);
      })
      .catch(() => {
        if (!cancelled) setRecords({});
      });
    return () => {
      cancelled = true;
    };
  }, [queryKey]);

  return records;
}
