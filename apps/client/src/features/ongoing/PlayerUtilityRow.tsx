import type { GameDataRefVM } from "../game-data/display/gameDataDisplay.types";
import { SummonerSpellDisplay } from "../game-data/display/SummonerSpellDisplay";
import { PerkDisplay } from "../game-data/display/PerkDisplay";
import { AugmentDisplay } from "../game-data/display/AugmentDisplay";
export function PlayerUtilityRow({ spells, perks, augments = [] }: { spells: GameDataRefVM[]; perks: GameDataRefVM[]; augments?: GameDataRefVM[] }) {
  if (!spells.length && !perks.length && !augments.length) return null;
  return <div className="gd-rich-utility-row" aria-label="召唤师技能与符文">
    <div>{spells.slice(0,2).map(({ id }, index) => <SummonerSpellDisplay id={id} key={`${id}-${index}`}/>)}</div>
    <div>{perks.map(({ id }, index) => <PerkDisplay id={id} key={`${id}-${index}`}/>)}</div>
    {augments.length > 0 && <div>{augments.slice(0,6).map(({ id }, index) => <AugmentDisplay id={id} key={`${id}-${index}`}/>)}</div>}
  </div>;
}
