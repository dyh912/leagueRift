import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { GameDataRichTooltip } from "../../game-data/display/GameDataRichTooltip";
import { describeMatchHighlightTag, sortedMatchHighlightTags } from "./matchHighlightTags.logic";
import type { MatchHighlightTag } from "./matchHighlightTags.types";

function TagPill({ tag, tooltip = true }: { tag: MatchHighlightTag; tooltip?: boolean }) {
  const view = describeMatchHighlightTag(tag);
  const pill = <span className={`match-tag match-tag--${view.tone} ${view.best ? "match-tag--best" : ""}`}>{view.label}</span>;
  return tooltip && view.content
    ? <GameDataRichTooltip label={view.label} content={view.content} tooltipClassName="match-tag-tooltip">{pill}</GameDataRichTooltip>
    : pill;
}

export function MatchHighlightTags({ tags }: { tags?: readonly MatchHighlightTag[] }) {
  const sorted = useMemo(() => sortedMatchHighlightTags(tags), [tags]);
  const container = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(sorted.length);
  useLayoutEffect(() => {
    const update = () => {
      const width = container.current?.clientWidth ?? 0;
      const children = Array.from(measure.current?.children ?? []) as HTMLElement[];
      if (!children.length) return;
      if (!width) { setVisible(0); return; }
      const widths = children.map((child) => child.offsetWidth);
      const gap = 4;
      const total = widths.reduce((sum, item) => sum + item, 0) + gap * (widths.length - 1);
      if (total <= width) { setVisible(widths.length); return; }
      let used = 0;
      let count = 0;
      for (const item of widths) {
        if (used + item + (count ? gap : 0) + gap + 44 > width) break;
        used += item + (count ? gap : 0);
        count += 1;
      }
      setVisible(count);
    };
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : undefined;
    if (container.current) observer?.observe(container.current);
    if (measure.current) observer?.observe(measure.current);
    let mounted = true;
    void document.fonts?.ready.then(() => { if (mounted) update(); });
    window.addEventListener("resize", update);
    return () => { mounted = false; observer?.disconnect(); window.removeEventListener("resize", update); };
  }, [sorted]);
  if (!sorted.length) return null;
  const hidden = sorted.slice(visible);
  return <div className="match-tags-inline" ref={container} aria-label="战绩表现标签" onClick={(event) => event.stopPropagation()}>
    <div className="match-tags-measure" ref={measure} aria-hidden="true">
      {sorted.map((tag, index) => <span className="match-tags-measure-item" key={`${tag.kind}-${index}`}><TagPill tag={tag} tooltip={false}/></span>)}
    </div>
    {sorted.slice(0, visible).map((tag, index) => <TagPill tag={tag} key={`${tag.kind}-${index}`}/>)}
    {hidden.length > 0 && <GameDataRichTooltip label={`查看另外 ${hidden.length} 个标签`}
      tooltipClassName="match-tag-tooltip match-tag-tooltip--overflow"
      content={<div className="match-tag-overflow-content">{hidden.map((tag, index) =>
        <span className="match-tag-overflow-item" key={`${tag.kind}-${index}`}
          tabIndex={0} aria-label={describeMatchHighlightTag(tag).content ?? describeMatchHighlightTag(tag).label}
          data-content={describeMatchHighlightTag(tag).content}>
          <TagPill tag={tag} tooltip={false}/></span>)}</div>}>
      <span className="match-tag match-tag--more">+{hidden.length}</span>
    </GameDataRichTooltip>}
  </div>;
}
