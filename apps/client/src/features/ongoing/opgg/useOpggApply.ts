import { useEffect, useRef, useState } from "react";
import { applyOpggItemSet, applyOpggRunes, applyOpggSummonerSpells } from "../../../bridge";
import { championName } from "../../../game-data";
import { useGameData } from "../../game-data/GameDataStore";
import type { OngoingOpggSettings } from "../ongoingSettings";
import { opggApplyKey } from "./opggRequestKey";
import { buildOpggItemSetRequest } from "./opggItemSetModel";
import { opggPositionLabel } from "./opggPositionResolver";
import type { ApplyOpggRuneRequest, ApplyOpggSummonerSpellsRequest, OpggChampionAssistantVM, OpggRequestContext } from "./opggAssistant.types";

export type OpggApplyKind = "runes" | "spells" | "items";
export type OpggApplyStatus = "idle" | "applying" | "applied" | "failed";
const labels = { runes: "推荐符文写入 League Client", spells: "召唤师技能写入 League Client", items: "装备方案导入" };

export function useOpggApply({ data, context, settings, simulation, phase, ready, championNames, readOnlyReason }: {
  data?: OpggChampionAssistantVM; context?: OpggRequestContext; settings: OngoingOpggSettings;
  simulation: boolean; phase?: string; ready: boolean; championNames?: ReadonlyMap<number, string>;
  readOnlyReason?: string;
}) {
  const gameData = useGameData();
  const applyKey = data && context ? opggApplyKey(context, data.meta.version) : "";
  const lastApplied = useRef<{ runes?: string; spells?: string; items?: string }>({});
  const attempted = useRef<Record<OpggApplyKind, Set<string>>>({ runes: new Set(), spells: new Set(), items: new Set() });
  const inflight = useRef(new Set<OpggApplyKind>());
  const [states, setStates] = useState<Partial<Record<OpggApplyKind, { key: string; status: OpggApplyStatus; message?: string }>>>({});
  const writable = ready && !simulation && !readOnlyReason && !data?.meta.developmentFixture && settings.enabled && phase === "champ-select";
  const writableRef = useRef({ writable, applyKey });
  writableRef.current = { writable, applyKey };
  const previousPhase = useRef(phase);
  useEffect(() => {
    if (phase === "champ-select" && previousPhase.current !== phase) {
      lastApplied.current = {};
      attempted.current = { runes: new Set(), spells: new Set(), items: new Set() };
      setStates({});
    }
    previousPhase.current = phase;
  }, [phase]);

  async function execute(kind: OpggApplyKind, action: () => Promise<void>) {
    if (!writableRef.current.writable || writableRef.current.applyKey !== applyKey || inflight.current.has(kind)) return;
    lastApplied.current[kind] = applyKey;
    attempted.current[kind].add(applyKey);
    inflight.current.add(kind);
    setStates((value) => ({ ...value, [kind]: { key: applyKey, status: "applying" } }));
    try {
      await action();
      setStates((value) => ({ ...value, [kind]: { key: applyKey, status: "applied" } }));
    } catch (reason: unknown) {
      const message = `数据正常，但${labels[kind]}失败：${reason instanceof Error ? reason.message : String(reason)}`;
      setStates((value) => ({ ...value, [kind]: { key: applyKey, status: "failed", message } }));
    } finally {
      inflight.current.delete(kind);
    }
  }
  const name = data ? championName(data.champion.id, championNames) : "";
  const pageName = `[LeagueRift · OP.GG] ${name} - ${opggPositionLabel(context?.position)}`;
  const applyRunes = (request: ApplyOpggRuneRequest) => execute("runes", () => applyOpggRunes({ ...request, pageName }));
  const applySpells = (request: ApplyOpggSummonerSpellsRequest) => execute("spells", () => applyOpggSummonerSpells({ ...request, championId: data?.champion.id }));
  const applyItems = () => execute("items", async () => {
    if (!data) return;
    const request = buildOpggItemSetRequest(data, name, gameData);
    if (!request.blocks.length) throw new Error("当前版本 GameData 中没有有效推荐装备");
    await applyOpggItemSet(request);
  });

  useEffect(() => {
    if (!writable || !settings.autoFollowPick || !data) return;
    if (settings.autoApplyRunes && data.runes[0] && lastApplied.current.runes !== applyKey && !attempted.current.runes.has(applyKey)) {
      const build = data.runes[0];
      void applyRunes({ championId: data.champion.id, pageName, primaryStyleId: build.primaryPageId, subStyleId: build.secondaryPageId, selectedPerkIds: [...build.primaryRuneIds, ...build.secondaryRuneIds, ...build.statModIds] });
    }
    if (settings.autoApplySpells && data.spells[0] && lastApplied.current.spells !== applyKey && !attempted.current.spells.has(applyKey)) {
      void applySpells({ spellIds: [data.spells[0].ids[0], data.spells[0].ids[1]], flashPosition: settings.flashPosition });
    }
    if (settings.autoApplyItems && Object.values(data.items).some((builds) => builds.length) && gameData.version && Object.keys(gameData.items).length && lastApplied.current.items !== applyKey && !attempted.current.items.has(applyKey)) void applyItems();
  }, [applyKey, data, writable, settings, gameData, states]);

  const status = (kind: OpggApplyKind): OpggApplyStatus => states[kind]?.key === applyKey ? states[kind]?.status ?? "idle" : "idle";
  const errors = Object.values(states).filter((state) => state?.key === applyKey && state.status === "failed").map((state) => state?.message);
  const disabledReason = simulation ? "历史战绩模拟模式不会修改当前客户端。" : readOnlyReason ?? (data?.meta.developmentFixture ? "开发 Fixture 不会修改当前客户端。" : !ready ? "推荐数据正在刷新，请等待当前英雄数据。" : phase !== "champ-select" ? "仅在英雄选择阶段修改客户端。" : undefined);
  return { applyRunes, applySpells, applyItems, status, errors, disabledReason };
}
