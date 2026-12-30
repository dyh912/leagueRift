import { useGameData } from "../GameDataStore";
import { GameAssetImage } from "../GameAssetImage";
import { ItemReferenceDisplay } from "./ItemReferenceDisplay";
import type { GameDataDisplayProps, ItemDetailVM, ItemReferenceVM } from "./gameDataDisplay.types";
import { itemDetailVM } from "./gameDataDisplay.vm";
import { GameDataDisplay } from "./GameDataDisplay";
import { RiotGameDataDescription } from "./RiotGameDataDescription";
import "./ItemDisplay.css";

function References({ label, items }: { label: string; items: ItemReferenceVM[] }) {
  return items.length ? <section className="gd-item-references" aria-label={label}><div>{items.map((item, index) =>
    <ItemReferenceDisplay key={`${item.id}-${index}`} item={item} content={item.detail ? <ItemDetailCard vm={item.detail}/> : undefined}/>)}</div></section> : null;
}
export function ItemDetailCard({ vm }: { vm: ItemDetailVM }) {
  return <div className="gd-item-tooltip" data-game-data-id={vm.id} data-missing-reason={vm.missingReason}
    data-game-data-source={import.meta.env.DEV ? vm.source : undefined}
    data-game-data-locale={import.meta.env.DEV ? vm.locale ?? "unknown" : undefined}
    data-game-data-version={import.meta.env.DEV ? vm.gameVersion : undefined}>
    <header className="gd-item-heading"><GameAssetImage candidates={vm.iconCandidates} alt=""/><div>
      <div className="gd-item-name"><strong>{vm.name}</strong> <span>({vm.id})</span></div>
      {vm.priceTotal !== undefined && <div className="gd-item-price">{vm.priceTotal} G{vm.price !== undefined && vm.price !== vm.priceTotal ? ` (合成 ${vm.price} G)` : ""}</div>}
    </div></header>
    <References label="合成材料" items={vm.from}/><References label="可升级为" items={vm.to}/>
    <RiotGameDataDescription description={vm.description} unavailableText={vm.missingReason === "LOCALIZED_METADATA_UNAVAILABLE" ? "暂无中文详细说明" : undefined}/>
  </div>;
}
export function ItemDisplay({ id, metadata, density, className, items }: GameDataDisplayProps & { items?: ReadonlyMap<number, Record<string, unknown>> }) {
  const snapshot = useGameData();
  const vm = itemDetailVM(id, metadata, items, snapshot);
  return <GameDataDisplay vm={vm} density={density} className={className} content={<ItemDetailCard vm={vm}/>}/>;
}
