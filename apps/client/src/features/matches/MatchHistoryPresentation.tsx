import type { ReactNode } from "react";
import "./MatchHistoryPresentation.css";

/** 战绩主页面与实时对局弹窗共用同一套战绩列表组件。 */
export function MatchHistoryPresentation({ children, className = "", standalone = false }: {
  children: ReactNode;
  className?: string;
  standalone?: boolean;
}) {
  const feed = <article className={`match-history-feed ${className}`}>{children}</article>;
  return standalone ? <div className="match-history-page ui-match-history-page match-history-presentation">{feed}</div> : feed;
}
