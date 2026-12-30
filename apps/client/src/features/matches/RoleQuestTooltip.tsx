import { GameDataRichTooltip } from "../game-data/display/GameDataRichTooltip";
import { RiotGameDataDescription } from "../game-data/display/RiotGameDataDescription";
import { parseRiotDescription } from "../game-data/display/richDescription";
import { LolAssetImage } from "../game-data/LolAssetImage";
import { type ReactNode } from "react";
import type { RoleQuestRewardViewModel } from "./roleQuestReward";
import "./RoleQuestTooltip.css";

export function RoleQuestTooltip({ reward }: { reward: RoleQuestRewardViewModel }) {
  const description = parseRiotDescription(reward.descriptionHtml, `role-quest:${reward.itemId}`);
  return <div className={`role-quest-tooltip role-quest-tooltip-${reward.kind}`}>
    <header>
      <LolAssetImage kind="item" id={reward.itemId} metadataIcon={reward.iconUrl} alt=""/>
      <div>
        <strong>{reward.name}</strong>
        <span>itemId {reward.itemId}</span>
      </div>
    </header>
    <div className="role-quest-tooltip-cost">{reward.goldText || "0 G"}</div>
    <section>
      <h4>{reward.title || "奖励"}</h4>
      <ul>
        {reward.rewardLines.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </section>
    {description && <RiotGameDataDescription description={description}/>}
  </div>;
}

export function RoleQuestRewardHover({
  reward,
  children,
  className = "",
}: {
  reward: RoleQuestRewardViewModel;
  children: ReactNode;
  className?: string;
}) {
  return <span className={`role-quest-reward-hover ${className}`.trim()}>
    <GameDataRichTooltip label={`查看${reward.name}详情`} content={<RoleQuestTooltip reward={reward}/>}>
      {children}
    </GameDataRichTooltip>
  </span>;
}
