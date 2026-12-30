import { GameDataRichTooltip } from "../../game-data/display/GameDataRichTooltip";
import type { SkillLevelUpVM } from "./skillLevelUps";
const time = (timestamp: number) => `${Math.floor(timestamp / 60000).toString().padStart(2,"0")}:${Math.floor(timestamp / 1000 % 60).toString().padStart(2,"0")}`;
export function SkillUpgradeSequence({ upgrades }: { upgrades: SkillLevelUpVM[] }) {
  return <div className="match-skill-sequence" aria-label="技能升级顺序">{upgrades.map((upgrade,index) => <span className="match-skill-entry" key={`${upgrade.timestamp}-${index}`}>
    <GameDataRichTooltip className={`match-skill-step match-skill-${upgrade.slot.toLowerCase()}${upgrade.evolved ? " match-skill-evolved" : ""}`}
      label={upgrade.evolved ? `${upgrade.slot} 技能进化，${time(upgrade.timestamp)}` : `第${upgrade.level}级 ${upgrade.slot} 技能，${time(upgrade.timestamp)} 升级`}
      content={<div className="match-skill-tooltip"><strong>{upgrade.slot} 技能{upgrade.evolved ? "进化" : "升级"}</strong><span>{upgrade.evolved ? "进化" : `第${upgrade.level}级`} · {time(upgrade.timestamp)}</span>
        <small>等级按有效技能升级事件顺序标记</small></div>}>
      <b aria-hidden="true">{upgrade.slot}</b>
      {upgrade.level !== undefined && <small className="match-skill-level" aria-hidden="true">{upgrade.level}</small>}
    </GameDataRichTooltip>
  </span>)}</div>;
}
