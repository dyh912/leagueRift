import { type ReactNode, useId } from "react";
import { createPortal } from "react-dom";
import type { PlayerCardTagVM } from "./playerCardTags";
import { EncounterTagHover } from "./EncounterTagHover";
import { usePlayerTagPortal } from "./usePlayerTagPortal";
import "./styles/PlayerTagPortal.css";

function PlayerTagHover({ tag, children }: { tag: PlayerCardTagVM; children: ReactNode }) {
  const hover = usePlayerTagPortal(240);
  const id = useId();
  return <span ref={hover.anchor} className="player-card-tag-hover" onMouseEnter={hover.show} onMouseLeave={hover.hide}
    onFocus={hover.show} onBlur={hover.hide} onKeyDown={event => { if (event.key === "Escape") hover.close(); }}
    aria-describedby={hover.open ? id : undefined} tabIndex={0}>
    {children}
    {hover.open && tag.tooltip && createPortal(<aside ref={hover.portal} id={id} className="game-data-tooltip player-card-tag-popover player-tag-detail-portal"
      onMouseEnter={hover.keep} onMouseLeave={hover.hide} style={hover.position} role="tooltip">
      {tag.tooltip}
    </aside>, document.body)}
  </span>;
}

function MoreTags({
  tags,
}: {
  tags: PlayerCardTagVM[];
}) {
  const hover = usePlayerTagPortal(260);
  return <span
    className="player-card-tag-hover"
    ref={hover.anchor}
    onMouseEnter={hover.show}
    onMouseLeave={hover.hide}
    onFocus={hover.show}
    onBlur={hover.hide}
    onKeyDown={event => { if (event.key === "Escape") hover.close(); }}
    tabIndex={0}
  >
    <span className="player-tag more-tags">+{tags.length}</span>
    {hover.open && createPortal(
      <aside ref={hover.portal} className="game-data-tooltip player-card-tag-popover more player-tag-detail-portal"
        onMouseEnter={hover.keep} onMouseLeave={hover.hide} onFocus={hover.keep} style={hover.position} role="tooltip">
        {tags.map((tag) => <div className="player-tag-more-entry" key={tag.id}>
          <TagItem tag={tag}/><span className="player-tag-more-explanation">{tag.tooltip}</span>
        </div>)}
      </aside>,
      document.body,
    )}
  </span>;
}

function TagItem({ tag, onOpenMatch }: { tag: PlayerCardTagVM; onOpenMatch?: (gameId: string) => void }) {
  const item = <span className={`player-tag ${tag.className}`}>{tag.text}</span>;
  if (tag.type === "met" && tag.encounterInfo) return <EncounterTagHover summary={tag.encounterInfo} onOpenMatch={onOpenMatch}>{item}</EncounterTagHover>;
  return tag.tooltip
    ? <PlayerTagHover tag={tag}>{item}</PlayerTagHover>
    : item;
}

export function PlayerCardTagsArea({
  tags,
  fullRow,
  fullRowFirst,
  maxVisible = 12,
  onOpenMatch,
}: {
  tags: PlayerCardTagVM[];
  fullRow?: ReactNode;
  fullRowFirst?: boolean;
  maxVisible?: number;
  onOpenMatch?: (gameId: string) => void;
}) {
  const visibleTags = tags.slice(0, maxVisible);
  const hiddenTags = tags.slice(maxVisible);
  const beforeFullRow = fullRowFirst ? [] : visibleTags.filter((tag) => tag.order < 30);
  const afterFullRow = fullRowFirst ? visibleTags : visibleTags.filter((tag) => tag.order >= 30);

  if (!visibleTags.length && !fullRow) return null;

  return <div className="player-card-tags">
    {beforeFullRow.map((tag) => <TagItem tag={tag} onOpenMatch={onOpenMatch} key={tag.id}/>)}
    {fullRow && <div className="player-card-tags-full-row">{fullRow}</div>}
    {afterFullRow.map((tag) => <TagItem tag={tag} onOpenMatch={onOpenMatch} key={tag.id}/>)}
    {hiddenTags.length > 0 && <MoreTags tags={hiddenTags}/>}
  </div>;
}
