import { useEffect, useState } from "react";
import type { CurrentGameSnapshot } from "@leaguerift/game-bridge";
import { getOpggMetadata } from "../../../bridge";
import type { OngoingOpggSettings } from "../ongoingSettings";
import { buildOpggRequestContext, opggChampionName } from "./opggAssistantModel";
import type { OpggMetadataDto, OpggMode, OpggPosition, OpggRankingsRequest, OpggRequestContext } from "./opggAssistant.types";

type OpggView = "rankings" | "browse" | "current";

export function useOpggAssistantView(snapshot: CurrentGameSnapshot | undefined, settings: OngoingOpggSettings, simulation: boolean, championNames?: ReadonlyMap<number, string>) {
  const [view, setView] = useState<OpggView>();
  const [champion, setChampion] = useState(0);
  const [browseMode, setBrowseMode] = useState<OpggMode>("ranked");
  const [browsePosition, setBrowsePosition] = useState<OpggPosition>("top");
  const [manualPosition, setManualPosition] = useState<{ key: string; value: OpggPosition }>();
  const [region, setRegion] = useState(settings.region);
  const [tier, setTier] = useState(settings.tier);
  const [selectedVersion, setSelectedVersion] = useState<{ key: string; value: string }>();
  const current = buildOpggRequestContext(snapshot, settings, undefined, championNames);
  const live = snapshot?.phase === "champ-select" || snapshot?.phase === "game-start" || snapshot?.phase === "in-game";
  const canOpenCurrent = Boolean((live || simulation) && current && !current.unsupportedReason);
  const showCurrent = Boolean(canOpenCurrent && (view === "current" || (!view && (simulation || (settings.autoFollowPick && current?.championId)))));
  const showRankings = !showCurrent && view !== "browse" && browseMode !== "hextech_aram";
  const mode = showCurrent && current ? current.mode : browseMode;
  const positionKey = `${snapshot?.gameId ?? ""}:${snapshot?.phase ?? ""}:${current?.detectedPosition ?? ""}`;
  const position = mode !== "ranked" ? "none" : showCurrent
    ? (manualPosition?.key === positionKey ? manualPosition.value : current?.position) ?? "none"
    : browsePosition;
  const metadataKey = `${region}:${mode}`;
  const version = selectedVersion?.key === metadataKey && mode !== "hextech_aram" ? selectedVersion.value : undefined;
  const filters: OpggRankingsRequest = { mode, region: mode === "hextech_aram" ? "global" : region, tier: mode === "arena" || mode === "hextech_aram" ? "all" : tier, version };
  const championId = showCurrent ? current?.championId ?? 0 : champion;
  const context: OpggRequestContext = {
    ...filters, position, championId,
    championName: championId ? opggChampionName(championId, championNames) : undefined,
  };

  useEffect(() => { setRegion(settings.region); setTier(settings.tier); }, [settings.region, settings.tier]);
  useEffect(() => { if (snapshot?.phase !== "champ-select") setManualPosition(undefined); }, [snapshot?.phase, snapshot?.gameId]);

  const [metadata, setMetadata] = useState<{ key: string; data?: OpggMetadataDto; error?: boolean }>();
  useEffect(() => {
    if (!settings.enabled || mode === "hextech_aram") return;
    let disposed = false;
    void getOpggMetadata({ region, mode }).then((data) => {
      if (!disposed) setMetadata({ key: metadataKey, data });
    }, () => {
      if (!disposed) setMetadata({ key: metadataKey, error: true });
    });
    return () => { disposed = true; };
  }, [settings.enabled, region, mode, metadataKey]);

  return {
    context, filters, position, canOpenCurrent, showCurrent, showRankings,
    metadata: metadata?.key === metadataKey ? metadata.data : undefined,
    metadataError: metadata?.key === metadataKey && metadata.error,
    setView,
    setPosition(value: OpggPosition) {
      if (showCurrent) setManualPosition({ key: positionKey, value });
      else setBrowsePosition(value);
    },
    updateFilters(change: Partial<OpggRankingsRequest>) {
      if (change.mode) setBrowseMode(change.mode);
      if (change.region) setRegion(change.region);
      if (change.tier) setTier(change.tier);
      if ("version" in change) setSelectedVersion(change.version ? { key: metadataKey, value: change.version } : undefined);
      else if (change.mode || change.region) setSelectedVersion(undefined);
    },
    selectChampion(id: number, cachedVersion?: string) {
      setChampion(id);
      setView("browse");
      if (showCurrent) {
        setBrowseMode(mode);
        if (position !== "none") setBrowsePosition(position);
      }
      if (cachedVersion) setSelectedVersion({ key: metadataKey, value: cachedVersion });
    },
  };
}
