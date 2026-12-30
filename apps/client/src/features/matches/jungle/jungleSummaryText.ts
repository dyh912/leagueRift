import type { JunglePreferenceData, JunglePreferenceViewModel, JunglePreferenceTabKey, JungleObjectiveTextMode } from "../JunglePreferenceViewModel";

function percentage(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function decimal(value: number | null): string {
  if (value === null) return "—";
  return value >= 10 ? value.toFixed(1) : value.toFixed(2).replace(/\.?0+$/, "");
}

function rateText(rate: number | null) {
  return rate === null ? "—" : percentage(rate);
}

export function preferenceText(data: JunglePreferenceData) {
  return `${data.mapPreference.text}${data.mapPreference.percentage === null ? "" : ` ${data.mapPreference.percentage}%`}`;
}

export function activeTabLabel(viewModel: JunglePreferenceViewModel, activeKey: JunglePreferenceTabKey) {
  const label = viewModel.tabs.find((tab) => tab.key === activeKey)?.label ?? "总体";
  return label.replace(/\(\d+\)$/, "");
}

function objectiveSummaryText(data: JunglePreferenceData, mode: JungleObjectiveTextMode) {
  const objectives = data.objectives;
  if (mode === "single") {
    return `资源：一龙率${rateText(objectives.firstDragonRate)}，小龙单刷率${rateText(objectives.soloDragonRate)}，本局小龙${decimal(objectives.avgDragons)}，本局潮虫${decimal(objectives.avgVoidgrubs)}，本局先锋${decimal(objectives.avgHeralds)}，本局大龙${decimal(objectives.avgBarons)}`;
  }
  return `资源：一龙率${rateText(objectives.firstDragonRate)}，小龙单刷率${rateText(objectives.soloDragonRate)}，场均小龙${decimal(objectives.avgDragons)}，场均潮虫${decimal(objectives.avgVoidgrubs)}，场均先锋${decimal(objectives.avgHeralds)}，场均大龙${decimal(objectives.avgBarons)}`;
}

export function summaryText(viewModel: JunglePreferenceViewModel, data: JunglePreferenceData, mode: JungleObjectiveTextMode) {
  const blue = data.firstClear.blueSide;
  const red = data.firstClear.redSide;
  return [
    `【打野偏好】${viewModel.player.championName} ${data.sampleCount}场`,
    `地图：上${data.mapPreference.topWeight} 中${data.mapPreference.midWeight} 下${data.mapPreference.botWeight} | ${preferenceText(data)}`,
    `首清：蓝色方${blue ? `${blue.ownRate !== null ? blue.ownText : ""}${blue.invadeRate !== null ? `，${blue.invadeText}` : ""}` : "暂无样本"}；红色方${red ? `${red.ownRate !== null ? red.ownText : ""}${red.invadeRate !== null ? `，${red.invadeText}` : ""}` : "暂无样本"}`,
    `前期：${data.earlyGank.overall.level3Text}，${data.earlyGank.overall.level4Text}`,
    objectiveSummaryText(data, mode),
  ].join("\n");
}
