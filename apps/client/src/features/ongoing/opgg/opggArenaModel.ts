import type { OpggChampionAssistantVM } from "./opggAssistant.types";

export function opggVisibleSections(data: OpggChampionAssistantVM) {
  const mode = data.meta.mode;
  return {
    matchups: mode === "ranked" && (data.matchups.difficult.length + data.matchups.favorable.length > 0),
    synergies: mode === "ranked" || data.synergies.length > 0,
    runes: mode !== "arena" && mode !== "hextech_aram" && data.runes.length > 0,
    spells: mode !== "arena" && mode !== "hextech_aram" && data.spells.length > 0,
    skills: data.skills.length > 0,
    items: Object.values(data.items).some((builds) => builds.length > 0),
    augments: mode === "arena" && Boolean(data.augments?.length),
    kiwiAugments: mode === "hextech_aram" && Boolean(data.kiwiAugments?.length),
  };
}
