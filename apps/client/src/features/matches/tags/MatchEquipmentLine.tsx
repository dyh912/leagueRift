import type { ReactNode } from "react";
import { MatchHighlightTags } from "./MatchHighlightTags";
import type { MatchHighlightTag } from "./matchHighlightTags.types";
import "./MatchEquipmentLine.css";

export function MatchEquipmentLine({ children, tags }: {
  children: ReactNode;
  tags?: readonly MatchHighlightTag[];
}) {
  return <div className="match-equipment-line">
    {children}
    <MatchHighlightTags tags={tags}/>
  </div>;
}
