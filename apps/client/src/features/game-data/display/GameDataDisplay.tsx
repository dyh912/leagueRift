import { type ReactNode } from "react";
import { GameAssetImage } from "../GameAssetImage";
import type { GameDataDensity, RichGameDataVM } from "./gameDataDisplay.types";
import { GameDataRichTooltip } from "./GameDataRichTooltip";
import { RiotGameDataDescription } from "./RiotGameDataDescription";

export function RichGameDataCard({ vm, meta, children }: { vm: RichGameDataVM; meta?: ReactNode; children?: ReactNode }) {
  return <div className="gd-rich-card" data-game-data-id={vm.id} data-missing-reason={vm.missingReason}
    data-game-data-source={import.meta.env.DEV ? vm.source : undefined}
    data-game-data-locale={import.meta.env.DEV ? vm.locale ?? "unknown" : undefined}
    data-game-data-version={import.meta.env.DEV ? vm.gameVersion : undefined}>
    <header><GameAssetImage candidates={vm.iconCandidates} alt=""/><div><strong>{vm.name}</strong>
      {import.meta.env.DEV || vm.missingReason === "METADATA_NOT_FOUND" || vm.missingReason === "UNKNOWN_SPECIAL_MODE_ID" ? <small>ID {vm.id}</small> : null}</div></header>
    {meta && <div className="gd-rich-meta">{meta}</div>}
    <RiotGameDataDescription description={vm.description} unavailableText={vm.missingReason === "LOCALIZED_METADATA_UNAVAILABLE" ? "暂无中文详细说明" : undefined}/>{children}
  </div>;
}
export function GameDataDisplay({ vm, density = "summary", className, content, onOpen, iconLabel }: {
  vm: RichGameDataVM; density?: GameDataDensity; className?: string; content: ReactNode; onOpen?: () => void; iconLabel?: string;
}) {
  const icon = <GameAssetImage candidates={vm.iconCandidates} className={className} alt={vm.name} title={density === "compact" ? vm.name : undefined}/>;
  if (density === "compact") return icon;
  if (density === "detail") return <div className="gd-rich-density-detail">{content}</div>;
  return <GameDataRichTooltip label={`查看${iconLabel ?? vm.name}详情`} content={content} onOpen={onOpen}>{icon}</GameDataRichTooltip>;
}
