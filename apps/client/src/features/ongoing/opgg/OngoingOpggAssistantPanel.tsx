import { useEffect, useMemo, useRef, useState } from "react";
import type { CurrentGameSnapshot } from "@leaguerift/game-bridge";
import { getOpggMetadata } from "../../../bridge";
import type { OngoingOpggSettings } from "../ongoingSettings";
import { opggTierOptions } from "../ongoingSettings";
import { buildOpggRequestContext, isOpggRequestReady } from "./opggAssistantModel";
import { opggPositionLabel } from "./opggPositionResolver";
import type { OpggMetadataDto, OpggPosition } from "./opggAssistant.types";
import { OpggContextHeader } from "./OpggContextHeader";
import { OpggFilterBar } from "./OpggFilterBar";
import { OpggSourceBar } from "./OpggSourceBar";
import { OpggMatchups } from "./OpggMatchups";
import { OpggSynergies } from "./OpggSynergies";
import { OpggArenaAugments } from "./OpggArenaAugments";
import { OpggRuneBuilds } from "./OpggRuneBuilds";
import { OpggSpellBuilds } from "./OpggSpellBuilds";
import { OpggSkillBuilds } from "./OpggSkillBuilds";
import { OpggItemBuilds } from "./OpggItemBuilds";
import { OpggEmptyState } from "./OpggEmptyState";
import { OpggSkeleton } from "./OpggSkeleton";
import { OpggErrorState } from "./OpggErrorState";
import { useOpggAssistantData } from "./useOpggAssistantData";
import { useOpggApply } from "./useOpggApply";
import { opggVisibleSections } from "./opggArenaModel";
import "./OngoingOpggAssistantPanel.css";

export function OngoingOpggAssistantPanel({ snapshot, simulation = false, championNames, settings }: {
  snapshot?: CurrentGameSnapshot; simulation?: boolean; championNames?: ReadonlyMap<number, string>; settings: OngoingOpggSettings;
}) {
  const [requestedChampion, setRequestedChampion] = useState<number>();
  const [manualPosition, setManualPosition] = useState<OpggPosition>();
  const [region, setRegion] = useState(settings.region);
  const [tier, setTier] = useState(settings.tier);
  const [metadata, setMetadata] = useState<OpggMetadataDto>();
  const [metadataError, setMetadataError] = useState(false);
  const previousDetectedPosition = useRef<string | undefined>(undefined);
  const context = useMemo(() => buildOpggRequestContext(snapshot, { ...settings, region, tier }, manualPosition, championNames), [snapshot, settings, region, tier, manualPosition, championNames]);
  useEffect(() => { setRegion(settings.region); setTier(settings.tier); }, [settings.region, settings.tier]);
  useEffect(() => {
    if (!settings.autoFollowPick) return;
    if (context?.detectedPosition && context.detectedPosition !== previousDetectedPosition.current) setManualPosition(undefined);
    previousDetectedPosition.current = context?.detectedPosition;
  }, [context?.detectedPosition, settings.autoFollowPick]);
  useEffect(() => {
    setMetadata(undefined); setMetadataError(false);
    if (!settings.enabled || !context || context.unsupportedReason) return;
    let disposed = false;
    void getOpggMetadata({ region, mode: context.mode }).then((value) => { if (!disposed) setMetadata(value); }).catch(() => { if (!disposed) setMetadataError(true); });
    return () => { disposed = true; };
  }, [region, context?.mode, context?.unsupportedReason, settings.enabled]);

  const manual = !settings.autoFollowPick && !simulation;
  const paused = manual && requestedChampion !== context?.championId;
  useEffect(() => { setRequestedChampion(undefined); }, [snapshot?.gameId, context?.championId, manual]);
  const { data: currentData, displayedContext, loading, transitioning, readyToApply, error, retry } = useOpggAssistantData(context, settings.enabled && !paused);
  const apply = useOpggApply({ data: currentData, context: displayedContext, settings, simulation, phase: snapshot?.phase, ready: readyToApply, championNames });
  const sections = currentData && opggVisibleSections(currentData);
  const requestReady = isOpggRequestReady(context);
  const pendingLabel = `${context?.championName ?? "当前英雄"} · ${opggPositionLabel(context?.position)} · ${opggTierOptions.find((option) => option.id === tier)?.label ?? tier}`;
  return <section className="opgg-assistant-panel">
    <OpggContextHeader snapshot={snapshot} context={displayedContext} data={currentData} championNames={championNames}/>
    {!settings.enabled ? <OpggEmptyState title="OP.GG 助手已关闭" detail="可在设置 → 对局 → OPGG 助手中重新启用。"/> : <>
      <OpggFilterBar mode={context?.unsupportedReason ? undefined : context?.mode} position={context?.position} region={region} tier={tier} version={currentData?.meta.version} metadata={metadata} onPositionChange={setManualPosition} onRegionChange={setRegion} onTierChange={setTier}/>
      {paused && context?.championId && !context.unsupportedReason ?
        <button type="button" className="opgg-manual-load" onClick={() => setRequestedChampion(context.championId)}>加载当前英雄推荐</button> : null}
      <OpggSourceBar data={currentData}/>
      {metadataError && <span className="opgg-assistant-muted">OP.GG 选项元数据暂时不可用，使用 LeagueRift 兼容选项。</span>}
      {loading && currentData && <div className="opgg-assistant-refresh-note" role="status">正在刷新到：{pendingLabel}。下方暂时显示 {displayedContext?.championName} · {opggPositionLabel(displayedContext?.position)} 的上一份数据。</div>}
      {!snapshot && <OpggEmptyState title="连接英雄联盟客户端后可使用 OPGG 助手"/>}
      {snapshot && context?.unsupportedReason && <OpggEmptyState title="当前模式暂未支持 OP.GG 英雄分析" detail="OP.GG 当前未提供该模式的独立统计数据。"/>}
      {snapshot && !context?.unsupportedReason && !context?.championId && <OpggEmptyState title={manual ? "选择英雄后可手动加载" : "选择一个英雄后自动加载"} detail="当前正在监听英雄选择。"/>}
      {snapshot && !context?.unsupportedReason && context?.championId && !requestReady && <OpggEmptyState title="当前分路未知" detail="请选择一个位置后加载 OP.GG 数据。"/>}
      {loading && !currentData && <OpggSkeleton label={`正在加载 ${pendingLabel}`}/>}
      {error && <OpggErrorState message={error} onRetry={retry}/>}
      {currentData && sections && <div className="opgg-assistant-content-grid" aria-busy={loading} data-transitioning={transitioning}>
        {(sections.matchups || sections.synergies) && <div className="opgg-assistant-row opgg-assistant-wide">
          {sections.matchups && <OpggMatchups difficult={currentData.matchups.difficult} favorable={currentData.matchups.favorable} championNames={championNames}/>}
          {sections.synergies && <OpggSynergies key={currentData.champion.id} synergies={currentData.synergies} championNames={championNames}/>}
        </div>}
        {sections.augments && <OpggArenaAugments key={currentData.champion.id} builds={currentData.augments}/>}
        {sections.kiwiAugments && <OpggArenaAugments key={currentData.champion.id} kiwi={currentData.kiwiAugments}/>}
        {sections.runes && <OpggRuneBuilds championId={currentData.champion.id} builds={currentData.runes} applying={apply.status("runes") === "applying"} onApply={apply.applyRunes} disabledReason={apply.disabledReason}/>}
        {sections.spells && <OpggSpellBuilds builds={currentData.spells} applying={apply.status("spells") === "applying"} flashPosition={settings.flashPosition} onApply={apply.applySpells} disabledReason={apply.disabledReason}/>}
        {sections.skills && <div className="opgg-assistant-wide"><OpggSkillBuilds championId={currentData.champion.id} builds={currentData.skills}/></div>}
        {sections.items && <OpggItemBuilds items={currentData.items} status={apply.status("items")} onApply={apply.applyItems} disabledReason={apply.disabledReason}/>}
        {!Object.values(sections).some(Boolean) && <OpggEmptyState title={currentData.meta.mode === "ranked" ? "当前位置暂无足够样本" : "当前英雄暂无足够样本"}/>}
      </div>}
      {apply.errors.map((message) => <div className="opgg-assistant-inline-error" role="alert" key={message}>{message}</div>)}
    </>}
  </section>;
}
