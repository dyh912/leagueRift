export type RoleQuestRewardKind = "top" | "jungle" | "mid" | "bot" | "support";

export interface RoleQuestRewardOverride {
  kind: RoleQuestRewardKind;
  name: string;
  title?: string;
  goldText?: string;
  rewardLines: string[];
  descriptionHtml?: string;
}

const topRewardLines = [
  "强化你的传送技能，在使用时会获得一个最大生命值护盾。",
  "固定额外经验，从所有来源获得更多经验，以及等级上限提升。",
];

const jungleRewardLines = [
  "惩戒 / 宠物升级，提升打野任务完成后的野区能力。",
  "获得野区移动速度。",
  "从大型野怪获得额外金币和经验。",
];

const midRewardLines = [
  "获得三级鞋 / 任务升级鞋。",
  "强化回城节奏，缩短中路回补与支援成本。",
];

const botRewardLines = [
  "获得额外金币和持续金币收益。",
  "鞋子移动到分路任务槽，为 6 件常规装备保留布局。",
];

const supportRewardLines = [
  "辅助任务升级。",
  "控制守卫进入任务槽，不占用普通装备格。",
];

export const defaultRoleQuestRewardLines: Record<RoleQuestRewardKind, string[]> = {
  top: topRewardLines,
  jungle: jungleRewardLines,
  mid: midRewardLines,
  bot: botRewardLines,
  support: supportRewardLines,
};

export const roleQuestRewardOverrides: Record<number, RoleQuestRewardOverride> = {
  1200: {
    kind: "top",
    name: "上路任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: topRewardLines,
  },
  1201: {
    kind: "mid",
    name: "中路任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: midRewardLines,
  },
  1202: {
    kind: "bot",
    name: "下路任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: botRewardLines,
  },
  1203: {
    kind: "support",
    name: "辅助任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: supportRewardLines,
  },
  1204: {
    kind: "jungle",
    name: "打野任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: jungleRewardLines,
  },
  1205: {
    kind: "jungle",
    name: "打野任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: jungleRewardLines,
  },
  1206: {
    kind: "mid",
    name: "中路任务奖励",
    goldText: "0 G",
    rewardLines: midRewardLines,
  },
  1207: {
    kind: "bot",
    name: "下路任务奖励",
    goldText: "0 G",
    rewardLines: botRewardLines,
  },
  1208: {
    kind: "support",
    name: "辅助任务奖励",
    goldText: "0 G",
    rewardLines: supportRewardLines,
  },
  1209: {
    kind: "jungle",
    name: "打野任务奖励",
    goldText: "0 G",
    rewardLines: jungleRewardLines,
  },
  1210: {
    kind: "jungle",
    name: "打野任务奖励",
    goldText: "0 G",
    rewardLines: jungleRewardLines,
  },
  1211: {
    kind: "jungle",
    name: "打野任务奖励",
    goldText: "0 G",
    rewardLines: jungleRewardLines,
  },
  1220: {
    kind: "top",
    name: "上路任务奖励",
    goldText: "0 G",
    rewardLines: [
      "获得额外传送行动。",
      "固定额外经验，从所有来源获得更多经验，以及等级上限提升。",
    ],
  },
  1221: {
    kind: "top",
    name: "上路任务奖励",
    goldText: "0 G",
    rewardLines: topRewardLines,
  },
  1222: {
    kind: "top",
    name: "上路任务",
    title: "任务进行中",
    goldText: "任务奖励",
    rewardLines: topRewardLines,
  },
};
