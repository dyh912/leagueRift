import { type ReactNode } from "react";
import type { RecentMatch } from "@leaguerift/game-bridge";
import { GameAssetImage } from "../game-data/GameAssetImage";
import { useQueuePresentations } from "./useQueuePresentations";
import { UiSelect, type UiSelectOption } from "../../ui/UiSelect";
import {
  ClearIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterIcon,
  InfoIcon,
} from "./MatchHistoryIcons";
import { type MatchMode, type MatchQueueFilter } from "./matchHistorySupport";
import "./MatchHistorySidebarControls.css";

type QueueOption = UiSelectOption & {
  value: MatchQueueFilter;
  labelText: string;
};

type MatchHistorySidebarControlsProps = {
  mode: MatchMode;
  matches: RecentMatch[];
  pageSize: number;
  pageSizeOptions: number[];
  currentPage: number;
  loading: boolean;
  canMoveNext: boolean;
  filtersActive: boolean;
  activeFilterCount: number;
  filterPanelOpen: boolean;
  filterDescription: string;
  filterPanel?: ReactNode;
  onModeChange: (mode: MatchMode) => void;
  onPageSizeChange: (pageSize: number) => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
  onToggleFilterPanel: () => void;
  onClearFilters: () => void;
};

export function QueueLabel({ label, candidates }: { label: string; candidates: readonly string[] }) {
  return <span className="match-history-queue-option">
    <GameAssetImage candidates={candidates} alt="" aria-hidden="true" width={20} height={20}/>
    <span>{label}</span>
  </span>;
}

export function MatchHistorySidebarControls({
  mode,
  matches,
  pageSize,
  pageSizeOptions,
  currentPage,
  loading,
  canMoveNext,
  filtersActive,
  activeFilterCount,
  filterPanelOpen,
  filterDescription,
  filterPanel,
  onModeChange,
  onPageSizeChange,
  onPreviousPage,
  onNextPage,
  onToggleFilterPanel,
  onClearFilters,
}: MatchHistorySidebarControlsProps) {
  const presentations = useQueuePresentations(matches);
  const queueOptions: QueueOption[] = presentations.map((presentation) => ({
    ...presentation,
    label: <QueueLabel label={presentation.labelText} candidates={presentation.candidates}/>,
  }));

  const selectedOption = queueOptions.find((option) => option.value === mode) ?? queueOptions[0];
  const pageSizeOptionsForSelect = pageSizeOptions.map<UiSelectOption>((size) => ({
    value: String(size),
    label: `${size} 项`,
  }));

  return <div className="match-history-sidebar-controls">
    <section className="match-history-sidebar-controls__section">
      <div className="match-history-sidebar-controls__label">
        <span>队列</span>
        <InfoIcon className="match-history-sidebar-controls__info"/>
      </div>
      <UiSelect
        className="match-history-sidebar-controls__queue-select"
        variant="compact"
        value={selectedOption?.value ?? "all"}
        ariaLabel="队列"
        options={queueOptions}
        onChange={(value) => onModeChange(value as MatchMode)}
      />
    </section>

    <section className="match-history-sidebar-controls__section">
      <div className="match-history-sidebar-controls__label">分页</div>
      <div className="match-history-sidebar-controls__pagination">
        <UiSelect
          className="match-history-sidebar-controls__page-size"
          variant="compact"
          value={String(pageSize)}
          ariaLabel="每页"
          options={pageSizeOptionsForSelect}
          onChange={(value) => onPageSizeChange(Number(value))}
        />
        <button
          type="button"
          className="match-history-sidebar-controls__page-button"
          aria-label="上一页"
          title="上一页"
          disabled={currentPage === 1 || loading}
          onClick={onPreviousPage}
        ><ChevronLeftIcon/></button>
        <span className="match-history-sidebar-controls__page-number" aria-label={`第 ${currentPage} 页`}>{currentPage}</span>
        <button
          type="button"
          className="match-history-sidebar-controls__page-button"
          aria-label="下一页"
          title="下一页"
          disabled={!canMoveNext || loading}
          onClick={onNextPage}
        ><ChevronRightIcon/></button>
      </div>
    </section>

    <section className="match-history-sidebar-controls__section">
      <div className="match-history-sidebar-controls__label">筛选</div>
      <div className="match-history-sidebar-controls__filter-row">
        <button
          type="button"
          className={`match-history-sidebar-controls__filter-button${filterPanelOpen ? " is-open" : ""}`}
          aria-expanded={filterPanelOpen}
          onClick={onToggleFilterPanel}
        >
          <FilterIcon/>
          <span>页内筛选</span>
          {activeFilterCount > 0 && <b>{activeFilterCount}</b>}
        </button>
        {filtersActive && <button
          type="button"
          className="match-history-sidebar-controls__clear-button"
          onClick={onClearFilters}
        ><ClearIcon/><span>清除</span></button>}
      </div>
      {(filterDescription || mode !== "all") && <div className="match-history-sidebar-controls__summary">
        <span>{selectedOption?.labelText ?? "所有模式"}</span>
        {filterDescription && <small>{filterDescription}</small>}
      </div>}
      {filterPanelOpen && filterPanel}
    </section>
  </div>;
}
