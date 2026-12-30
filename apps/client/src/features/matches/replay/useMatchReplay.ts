import { useEffect, useMemo, useRef, useState } from "react";
import type { MatchCoreDetail, ReplayMetadata } from "@leaguerift/game-bridge";
import { createReplayMetadata, downloadReplay, getReplayConfiguration, getReplayMetadata, watchReplay } from "../../../bridge";
import { replayCanAct, replayRequestFor } from "./replayModel";

export function useMatchReplay(detail?: MatchCoreDetail) {
  const request = useMemo(() => detail ? replayRequestFor(detail) : undefined, [detail]);
  const key = request ? `${request.platformId ?? ""}:${request.gameId}` : "";
  const [result, setResult] = useState<{ key: string; metadata: ReplayMetadata }>();
  const [busy, setBusy] = useState(false);
  const [pendingDownloadKey, setPendingDownloadKey] = useState<string>();
  const generation = useRef(0);
  const actionInFlight = useRef(false);
  const metadata: ReplayMetadata = result?.key === key ? result.metadata : {
    gameId: request?.gameId ?? "", state: request ? "checking" : "unavailable",
  };

  useEffect(() => {
    const id = ++generation.current;
    const publish = (value: ReplayMetadata) => {
      if (id !== generation.current) return;
      setResult({ key, metadata: value });
    };
    const fail = (reason: unknown) => publish({ gameId: request?.gameId ?? "", state: "error", reason: String(reason) });
    const initialize = async () => {
      if (!request) return;
      setBusy(false);
      setPendingDownloadKey(undefined);
      try {
        const config = await getReplayConfiguration();
        if (id !== generation.current) return;
        if (config.isReplaysEnabled !== true || config.isReplaysForMatchHistoryEnabled === false) {
          publish({ gameId: request.gameId, state: "unavailable", reason: config.reason }); return;
        }
        if (!request.platformId || !config.platformId) {
          publish({ gameId: request.gameId, state: "unavailable", reason: "无法确认此对局所属客户端大区" }); return;
        }
        if (request.platformId.toUpperCase() !== config.platformId.toUpperCase()) {
          publish({ gameId: request.gameId, state: "unavailable", reason: "跨区对局无法由当前客户端下载回放" }); return;
        }
        publish(await createReplayMetadata(request));
      } catch (error) { fail(error); }
    };
    void initialize();
    return () => { ++generation.current; };
  }, [key, request]);

  // 初始化与操作共用单一轮询控制器，在组件卸载或切换对局时自动取消。
  useEffect(() => {
    if (!request || result?.key !== key) return;
    if (["watch", "incompatible", "unavailable", "error"].includes(result.metadata.state)) {
      if (pendingDownloadKey === key) setPendingDownloadKey(undefined);
      return;
    }
    // POST 成功后客户端可能尚未切换到下载中状态；持续轮询读取元数据，
    // 不虚构状态或进度，也不允许重复发起 POST。
    if (pendingDownloadKey !== key && !["checking", "downloading"].includes(result.metadata.state)) return;
    const id = generation.current;
    const timer = setTimeout(() => {
      void getReplayMetadata(request.gameId, request.platformId).then((value) => {
        if (id === generation.current) setResult({ key, metadata: value });
      }).catch((error) => {
        if (id === generation.current) setResult({ key, metadata: { gameId: request.gameId, state: "error", reason: String(error) } });
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [key, request, result, pendingDownloadKey]);

  const act = async () => {
    if (!request || actionInFlight.current || pendingDownloadKey === key || !replayCanAct(metadata)) return;
    actionInFlight.current = true;
    const id = generation.current;
    setBusy(true);
    try {
      const value = await (metadata.state === "watch" ? watchReplay : downloadReplay)(request.gameId, request.platformId);
      if (id === generation.current) {
        setResult({ key, metadata: value });
        if (metadata.state === "download") setPendingDownloadKey(key);
      }
    } catch (error) {
      if (id === generation.current) setResult({ key, metadata: { gameId: request.gameId, state: "error", reason: String(error) } });
    } finally {
      actionInFlight.current = false;
      if (id === generation.current) setBusy(false);
    }
  };
  return { metadata, busy: busy || pendingDownloadKey === key, act };
}
