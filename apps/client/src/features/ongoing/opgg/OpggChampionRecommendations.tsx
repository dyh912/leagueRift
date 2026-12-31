import { OpggMatchups } from "./OpggMatchups";
import { OpggSynergies } from "./OpggSynergies";
import { OpggArenaAugments } from "./OpggArenaAugments";
import { OpggRuneBuilds } from "./OpggRuneBuilds";
import { OpggSpellBuilds } from "./OpggSpellBuilds";
import { OpggSkillBuilds } from "./OpggSkillBuilds";
import { OpggItemBuilds } from "./OpggItemBuilds";
import { OpggEmptyState } from "./OpggEmptyState";
import { opggVisibleSections } from "./opggArenaModel";
import type { OpggChampionAssistantVM } from "./opggAssistant.types";
import type { useOpggApply } from "./useOpggApply";
import type { OngoingOpggSettings } from "../ongoingSettings";

export function OpggChampionRecommendations({ data, apply, flashPosition, championNames, onSelectChampion, transitioning }: {
  data: OpggChampionAssistantVM;
  apply: ReturnType<typeof useOpggApply>;
  flashPosition: OngoingOpggSettings["flashPosition"];
  championNames?: ReadonlyMap<number, string>;
  onSelectChampion: (id: number) => void;
  transitioning: boolean;
}) {
  const sections = opggVisibleSections(data);
  if (!Object.values(sections).some(Boolean)) {
    return <OpggEmptyState title={data.meta.mode === "ranked" ? "当前分路暂无足够样本" : "当前英雄暂无足够样本"}/>;
  }
  return <div className="opgg-assistant-content-grid" aria-busy={transitioning}>
    {(sections.runes || sections.skills || sections.items || sections.augments || sections.kiwiAugments) && <div className="opgg-assistant-stack">
      {sections.runes && <OpggRuneBuilds championId={data.champion.id} builds={data.runes} applying={apply.status("runes") === "applying"} onApply={apply.applyRunes} disabledReason={apply.disabledReason}/>}
      {sections.augments && <OpggArenaAugments builds={data.augments}/>}
      {sections.kiwiAugments && <OpggArenaAugments kiwi={data.kiwiAugments}/>}
      {sections.skills && <OpggSkillBuilds championId={data.champion.id} builds={data.skills}/>}
      {sections.items && <OpggItemBuilds items={data.items} status={apply.status("items")} onApply={apply.applyItems} disabledReason={apply.disabledReason}/>}
    </div>}
    {(sections.spells || sections.matchups || sections.synergies) && <div className="opgg-assistant-stack">
      {sections.spells && <OpggSpellBuilds builds={data.spells} applying={apply.status("spells") === "applying"} flashPosition={flashPosition} onApply={apply.applySpells} disabledReason={apply.disabledReason}/>}
      {sections.matchups && <OpggMatchups difficult={data.matchups.difficult} favorable={data.matchups.favorable} championNames={championNames} onSelectChampion={transitioning ? undefined : onSelectChampion}/>}
      {sections.synergies && <OpggSynergies synergies={data.synergies} championNames={championNames}/>}
    </div>}
  </div>;
}
