import { championName, positionName } from "../../game-data";
import { UiSelect } from "../../ui/UiSelect";
import type { MatchHistoryTimeRange } from "./matchHistoryLoadPolicy";
import { ClearIcon, FilterIcon } from "./MatchHistoryIcons";

export type WinFilter = "all" | "win" | "loss";
export type TimeRangeFilter = MatchHistoryTimeRange;
export type FilterMode = "simple" | "advanced";

export type MatchHistoryFilterState = {
  championId?: number;
  positions: string[];
  win: WinFilter;
  timeRange: TimeRangeFilter;
  customStart: string;
  customEnd: string;
  participantQuery: string;
  minKda: string;
  maxKda: string;
  premadeOnly: boolean;
  showPractice: boolean;
  showRemakes: boolean;
};

export const defaultMatchFilters: MatchHistoryFilterState = {
  positions: [],
  win: "all",
  timeRange: "all",
  customStart: "",
  customEnd: "",
  participantQuery: "",
  minKda: "",
  maxKda: "",
  premadeOnly: false,
  showPractice: false,
  showRemakes: false,
};

const positionOptions = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

type MatchFilterPopoverProps = {
  filters: MatchHistoryFilterState;
  filterMode: FilterMode;
  filtersActive: boolean;
  championFilterOptions: Array<[number, number]>;
  championNames?: ReadonlyMap<number, string>;
  loading: boolean;
  visibleCount: number;
  filteredCount: number;
  totalCount: number;
  onFilterModeChange: (mode: FilterMode) => void;
  onUpdateFilters: (patch: Partial<MatchHistoryFilterState>) => void;
  onClearFilters: () => void;
};

export function MatchFilterPopover({
  filters,
  filterMode,
  filtersActive,
  championFilterOptions,
  championNames,
  loading,
  visibleCount,
  filteredCount,
  totalCount,
  onFilterModeChange,
  onUpdateFilters,
  onClearFilters,
}: MatchFilterPopoverProps) {
  return <div className="match-filter-popover">
    <header>
      <div><FilterIcon/><strong>筛选</strong></div>
      <button type="button" onClick={onClearFilters} disabled={!filtersActive}><ClearIcon/>重置条件</button>
    </header>
    <div className="match-filter-mode-tabs" role="group" aria-label="筛选模式">
      <button type="button" className={filterMode === "simple" ? "active" : ""} onClick={() => onFilterModeChange("simple")}>简单筛选</button>
      <button type="button" className={filterMode === "advanced" ? "active" : ""} onClick={() => onFilterModeChange("advanced")}>高级筛选</button>
    </div>
    <section className="match-filter-field">
      <span>胜负</span>
      <div className="match-filter-radios">
        {([
          ["all", "全部"],
          ["win", "胜利"],
          ["loss", "失败"],
        ] as const).map(([value, label]) => <button
          type="button"
          className={filters.win === value ? "active" : ""}
          onClick={() => onUpdateFilters({ win: value })}
          key={value}
        ><i/>{label}</button>)}
      </div>
    </section>
    <label className="match-filter-field">
      <span>涉及英雄</span>
      <UiSelect
        value={filters.championId ? String(filters.championId) : ""}
        ariaLabel="涉及英雄"
        options={[
          { value: "", label: "请选择" },
          ...championFilterOptions.map(([championId, count]) => ({
            value: String(championId),
            label: `${championName(championId, championNames)} · ${count} 场`,
          })),
        ]}
        onChange={(value) => onUpdateFilters({ championId: value ? Number(value) : undefined })}
      />
    </label>
    <label className="match-filter-field">
      <span>位置</span>
      <UiSelect
        value={filters.positions[0] ?? ""}
        ariaLabel="位置"
        options={[{ value: "", label: "请选择" }, ...positionOptions.map((position) => ({ value: position, label: positionName(position) }))]}
        onChange={(value) => onUpdateFilters({ positions: value ? [value] : [] })}
      />
    </label>
    <label className="match-filter-field">
      <span>时间</span>
      <UiSelect
        value={filters.timeRange}
        ariaLabel="时间"
        options={[
          { value: "all", label: "全部时间" },
          { value: "24h", label: "近 24 小时" },
          { value: "3d", label: "近 3 天" },
          { value: "7d", label: "近 7 天" },
          { value: "30d", label: "近 30 天" },
          { value: "custom", label: "自定义" },
        ]}
        onChange={(value) => onUpdateFilters({ timeRange: value as TimeRangeFilter })}
      />
    </label>
    {filters.timeRange === "custom" && <div className="match-filter-field-row">
      <label className="match-filter-field">
        <span>开始</span>
        <input type="date" value={filters.customStart} onChange={(event) => onUpdateFilters({ customStart: event.target.value })}/>
      </label>
      <label className="match-filter-field">
        <span>结束</span>
        <input type="date" value={filters.customEnd} onChange={(event) => onUpdateFilters({ customEnd: event.target.value })}/>
      </label>
    </div>}

    {filterMode === "advanced" && <>
      <label className="match-filter-field">
        <span>涉及召唤师</span>
        <input
          value={filters.participantQuery}
          placeholder="输入玩家名 / 标签 / PUUID"
          onChange={(event) => onUpdateFilters({ participantQuery: event.target.value })}
        />
      </label>
      <div className="match-filter-field-row">
        <label className="match-filter-field">
          <span>最低 KDA</span>
          <input type="number" min="0" step="0.1" value={filters.minKda} onChange={(event) => onUpdateFilters({ minKda: event.target.value })}/>
        </label>
        <label className="match-filter-field">
          <span>最高 KDA</span>
          <input type="number" min="0" step="0.1" value={filters.maxKda} onChange={(event) => onUpdateFilters({ maxKda: event.target.value })}/>
        </label>
      </div>
      <label className="match-filter-toggle">
        <span>只看组队局</span>
        <button type="button" className={filters.premadeOnly ? "setting-toggle active" : "setting-toggle"} onClick={() => onUpdateFilters({ premadeOnly: !filters.premadeOnly })}><i/></button>
      </label>
      <label className="match-filter-toggle">
        <span>显示训练模式</span>
        <button type="button" className={filters.showPractice ? "setting-toggle active" : "setting-toggle"} onClick={() => onUpdateFilters({ showPractice: !filters.showPractice })}><i/></button>
      </label>
      <label className="match-filter-toggle">
        <span>显示重开局等</span>
        <button type="button" className={filters.showRemakes ? "setting-toggle active" : "setting-toggle"} onClick={() => onUpdateFilters({ showRemakes: !filters.showRemakes })}><i/></button>
      </label>
    </>}
    <span className="match-filter-popover-foot">
      {loading ? "正在读取历史战绩..." : `当前页 ${visibleCount} 场 · 已筛选 ${filteredCount} / 已读取 ${totalCount}`}
    </span>
  </div>;
}
