import { type ReactNode } from "react";
import { GameAssetImage } from "../game-data/GameAssetImage";
import { GameDataRichTooltip } from "../game-data/display/GameDataRichTooltip";
import { RiotGameDataDescription } from "../game-data/display/RiotGameDataDescription";
import { parseRiotDescription } from "../game-data/display/richDescription";
/** 旧调用点共用富文本展示解析器与悬浮生命周期管理。 */
export function SummaryHoverCard({ children, title, icon, description, meta, details }: {
  children: ReactNode; title: string; icon: string; description?: string; meta?: string; details?: ReactNode;
}) {
  return <GameDataRichTooltip label={`查看${title}详情`} content={<div className="gd-rich-card">
    <header><GameAssetImage candidates={[icon]} alt=""/><div><strong>{title}</strong>{meta && <small>{meta}</small>}</div></header>
    {details}<RiotGameDataDescription description={parseRiotDescription(description, title)}/>
  </div>}>{children}</GameDataRichTooltip>;
}
