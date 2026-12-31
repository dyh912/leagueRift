import type { JunglePreferenceData } from "../JunglePreferenceViewModel";
import { JungleMapImage, jungleAsset } from "./JungleMapImage";
import {
  JUNGLE_CAMPS,
  JUNGLE_CAMP_LABELS,
  type JungleCamp,
  type JungleSide,
  campPosition,
  mapToPixels,
} from "./akariMap";

const MAP_SIZE = 140;
const CAMP_DOT_SIZE = 10;

type CampEntry = {
  key: string;
  side: JungleSide;
  kind: "own" | "invade";
  camp: JungleCamp;
  count: number;
  total: number;
  laneClass: string;
  title: string;
};

function campEntries(data: JunglePreferenceData): CampEntry[] {
  const entries: CampEntry[] = [];
  for (const sideKey of ["blue", "red"] as const) {
    const detail = data.firstClearDetail[sideKey];
    if (!detail) continue;
    for (const kind of ["own", "invade"] as const) {
      const counts = detail[kind];
      const total = JUNGLE_CAMPS.reduce((sum, camp) => sum + counts[camp], 0);
      if (!total) continue;
      for (const camp of JUNGLE_CAMPS) {
        const count = counts[camp];
        if (!count) continue;
        const sideLabel = sideKey === "blue" ? "蓝色方" : "红色方";
        const kindLabel = kind === "own" ? "常规开" : "入侵开";
        entries.push({
          key: `${sideKey}-${kind}-${camp}`,
          side: kind === "invade" ? (sideKey === "blue" ? "red" : "blue") : sideKey,
          kind,
          camp,
          count,
          total,
          laneClass: sideKey === "blue" ? "blue-side" : "red-side",
          title: `${sideLabel} ${kindLabel} ${JUNGLE_CAMP_LABELS[camp]}：该营地 ${count} 次`,
        });
      }
    }
  }
  return entries;
}

function campPercentBreakdown(counts: Record<JungleCamp, number>, total: number): string {
  return JUNGLE_CAMPS
    .filter((camp) => counts[camp] > 0)
    .sort((left, right) => counts[right] - counts[left])
    .map((camp) => `${JUNGLE_CAMP_LABELS[camp]}开 ${Math.round((counts[camp] / Math.max(1, total)) * 100)}%`)
    .join("，");
}

function countText(count: number, total: number): string {
  return `${count} 次 · ${Math.round((count / Math.max(1, total)) * 100)}%`;
}

/**
 * 移植自 Akari 的 `FirstClearAndGankSummary`：10px 野怪圆点（入侵带琥珀色外环）、
 * 分阵营悬浮明细浮层、3 级 / 4 级击杀参与标记，以及常规开 / 入侵开统计行。
 */
export function FirstClearAndGankSummary({ data }: { data: JunglePreferenceData }) {
  const entries = campEntries(data);
  return <div className="jungle-clear-summary">
    <div className="jungle-clear-map" style={{ width: MAP_SIZE, height: MAP_SIZE }}>
      <JungleMapImage className="jungle-gank-map-bg"/>
      <svg className="jungle-gank-map-overlay" viewBox="0 0 100 100" aria-hidden="true">
        <polygon points="0,0 100,100 0,100" fill="rgba(60,140,255,0.08)"/>
        <polygon points="0,0 100,100 100,0" fill="rgba(255,60,60,0.08)"/>
        <line x1="0" y1="0" x2="100" y2="100" stroke="rgba(255,255,255,0.35)" strokeWidth={0.8} strokeDasharray="4,3"/>
      </svg>

      {entries.map((entry) => {
        const source = campPosition(entry.side, entry.camp);
        const { left, top } = mapToPixels(source.x, source.y, MAP_SIZE, MAP_SIZE);
        return <span
          className={`jungle-camp-dot ${entry.laneClass} ${entry.kind}`}
          data-side={entry.side}
          data-camp={entry.camp}
          data-kind={entry.kind}
          role="img"
          aria-label={entry.title}
          title={entry.title}
          style={{ left: `${left}px`, top: `${top}px`, width: `${CAMP_DOT_SIZE}px`, height: `${CAMP_DOT_SIZE}px` }}
          key={entry.key}
        >
          <img className="jungle-marker-image" src={jungleAsset(`markers/${entry.kind === "own" ? "normal" : "invade"}-start-dot.svg`)} alt=""/>
          <span className="jungle-camp-popover">
            <strong>{JUNGLE_CAMP_LABELS[entry.camp]}</strong>
            <span>该营地 {entry.count} 局</span>
            <span>{entry.kind === "own" ? "常规开" : "入侵开"}样本 {entry.total} 局</span>
          </span>
          <span className="jungle-camp-value">{countText(entry.count, entry.total)}</span>
        </span>;
      })}

      {data.maps.level3Samples.map((sample, index) => {
        const { left, top } = mapToPixels(sample.x, sample.y, MAP_SIZE, MAP_SIZE);
        return <span
          className="jungle-kill-mark level3"
          style={{ left: `${left}px`, top: `${top}px` }}
          title={`3 级抓 ${sample.lane}`}
          key={`level3-${index}`}
        >
          <img className="jungle-marker-image" src={jungleAsset("markers/level3-kill-x.svg")} alt=""/>
        </span>;
      })}
      {data.maps.level4Samples.map((sample, index) => {
        const { left, top } = mapToPixels(sample.x, sample.y, MAP_SIZE, MAP_SIZE);
        return <span
          className="jungle-kill-mark level4"
          style={{ left: `${left}px`, top: `${top}px` }}
          title={`4 级抓 ${sample.lane}`}
          key={`level4-${index}`}
        >
          <img className="jungle-marker-image" src={jungleAsset("markers/level4-kill-x.svg")} alt=""/>
        </span>;
      })}
    </div>

    <div className="jungle-clear-lines">
      <div className="jungle-clear-marker-legend">{[
        ["normal-start-dot", "常规开"], ["invade-start-dot", "入侵开"],
        ["level3-kill-x", "3级抓"], ["level4-kill-x", "4级抓"],
      ].map(([icon, label]) => <span key={icon}><img src={jungleAsset(`markers/${icon}.svg`)} alt=""/>{label}</span>)}</div>

      <div className="jungle-clear-group">
        <div className="jungle-summary-title">首清</div>
        {(["blue", "red"] as const).map((sideKey) => {
          const detail = data.firstClearDetail[sideKey];
          const sideLabel = sideKey === "blue" ? "蓝色方" : "红色方";
          const own = detail ? JUNGLE_CAMPS.reduce((sum, camp) => sum + detail.own[camp], 0) : 0;
          const invade = detail ? JUNGLE_CAMPS.reduce((sum, camp) => sum + detail.invade[camp], 0) : 0;
          const ownDetail = detail && own ? campPercentBreakdown(detail.own, own) : "";
          const invadeDetail = detail && invade ? campPercentBreakdown(detail.invade, invade) : "";
          return <div className="jungle-clear-side-row" key={`clear-${sideKey}`}>
            <span className="jungle-side-badge" data-side={sideKey}><i className="jungle-side-dot" aria-hidden="true"/>{sideLabel}</span>
            <div className="jungle-clear-side-body">
              <span className="jungle-clear-own">
                {!detail || !own
                  ? "无常规开样本"
                  : `常规开 ${Math.round((own / detail.games) * 100)}%${ownDetail ? `（${ownDetail}）` : ""}`}
              </span>
              {detail && invade > 0 && <span className="jungle-clear-invade">
                入侵开 {Math.round((invade / detail.games) * 100)}%{invadeDetail ? `（${invadeDetail}）` : ""}
              </span>}
            </div>
          </div>;
        })}
      </div>

      <div className="jungle-clear-group">
        <div className="jungle-summary-title">前期抓人</div>
        {(["blue", "red"] as const).map((sideKey) => {
          const sideLabel = sideKey === "blue" ? "蓝色方" : "红色方";
          const level3 = data.earlyGankDetail[sideKey]?.level3 ?? 0;
          const level4 = data.earlyGankDetail[sideKey]?.level4 ?? 0;
          const games = data.earlyGankDetail[sideKey]?.games ?? 0;
          return <div className="jungle-clear-side-row" key={`gank-${sideKey}`}>
            <span className="jungle-side-badge" data-side={sideKey}><i className="jungle-side-dot" aria-hidden="true"/>{sideLabel}</span>
            <div className="jungle-clear-side-body">
              <span className="jungle-clear-gank level3">
                {games ? `3 级抓 ${level3} / ${games} 局` : "无 3 级抓样本"}
              </span>
              <span className="jungle-clear-gank level4">
                {games ? `4 级抓 ${level4} / ${games} 局` : "无 4 级抓样本"}
              </span>
            </div>
          </div>;
        })}
      </div>
    </div>
  </div>;
}
