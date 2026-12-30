import type { ReactNode } from "react";
import { GameAssetImage } from "../GameAssetImage";
import type { ItemReferenceVM } from "./gameDataDisplay.types";
import { GameDataRichTooltip } from "./GameDataRichTooltip";

/** 视图模型仅提供一层子级详情，避免循环引用导致递归悬浮提示。 */
export function ItemReferenceDisplay({ item, content }: { item: ItemReferenceVM; content?: ReactNode }) {
  const price = item.priceTotal ?? item.price;
  const icon = <span className="gd-rich-item-reference"><GameAssetImage candidates={item.iconCandidates} alt={item.name}/>
    {price !== undefined && <small>{price}</small>}</span>;
  return content ? <GameDataRichTooltip label={`查看${item.name}详情`} content={content}>{icon}</GameDataRichTooltip> : icon;
}
