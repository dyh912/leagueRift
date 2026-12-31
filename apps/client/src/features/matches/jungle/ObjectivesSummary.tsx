import type { JungleObjectiveMetricView } from "../JunglePreferenceViewModel";
import { ObjectiveIcon } from "./JungleObjectiveIcons";

/**
 * 移植自 Akari 的 `ObjectivesSummary`：双列网格布局，每行包含图标、
 * 可截断标签、统计值以及可选的首条资源控制时间。
 */
export function ObjectivesSummary({ metrics, title = "野怪目标" }: {
  metrics: JungleObjectiveMetricView[];
  title?: string;
}) {
  if (!metrics.length) return null;
  return <div className="jungle-summary">
    <div className="jungle-summary-title">{title}</div>
    <div className="jungle-objective-grid">
      {metrics.map((metric) => (
        <div className="jungle-objective-item" key={metric.key}>
          <ObjectiveIcon icon={metric.icon}/>
          <span className="jungle-objective-label" title={metric.label}>{metric.label}</span>
          <strong className="jungle-objective-value">{metric.value}</strong>
          {metric.firstTime ? <span className="jungle-objective-time">（首条 {metric.firstTime}）</span> : null}
        </div>
      ))}
    </div>
  </div>;
}
