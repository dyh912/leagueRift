import { useMemo, useState } from "react";
import { builtinDraftChampion, fullChampionName } from "../../../draft-champions/championCatalogue";
import { ChampionAssetImage } from "../../../game-data/LolAssetImage";
import { OpggErrorState } from "../OpggErrorState";
import { OpggEmptyState } from "../OpggEmptyState";
import { OpggSkeleton } from "../OpggSkeleton";
import { OpggSourceBar } from "../OpggSourceBar";
import { formatOpggPercent, formatOpggTier, opggChampionName } from "../opggAssistantModel";
import type { OpggChampionStats, OpggPosition, OpggRankingsRequest } from "../opggAssistant.types";
import { useOpggRankings } from "./useOpggRankings";
import "./OpggRankingBoard.css";

const pageSize = 20;
type Metric = "tierRank" | "tier" | "winRate" | "pickRate" | "banRate" | "sampleSize" | "averagePlace" | "firstPlaceRate";
const columns: ReadonlyArray<{ key: Metric; label: string; ascending?: boolean; format: (value?: number) => string }> = [
  { key: "tierRank", label: "排名", ascending: true, format: (value) => value ? `#${value}` : "—" },
  { key: "tier", label: "Tier", ascending: true, format: formatOpggTier },
  { key: "winRate", label: "胜率", format: formatOpggPercent },
  { key: "pickRate", label: "登场率", format: formatOpggPercent },
  { key: "banRate", label: "禁用率", format: formatOpggPercent },
  { key: "sampleSize", label: "样本数", format: (value) => value?.toLocaleString("zh-CN") ?? "—" },
];
const arenaColumns: typeof columns = [
  { key: "averagePlace", label: "平均名次", ascending: true, format: (value) => value?.toFixed(2) ?? "—" },
  { key: "firstPlaceRate", label: "第一名率", format: formatOpggPercent },
];

function compareMetric(left: OpggChampionStats, right: OpggChampionStats, key: Metric, ascending: boolean) {
  const a = left[key];
  const b = right[key];
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  return ascending ? a - b : b - a;
}

export function OpggRankingBoard({ filters, position, championNames, onSelect }: {
  filters: OpggRankingsRequest;
  position: OpggPosition;
  championNames?: ReadonlyMap<number, string>;
  onSelect: (id: number, version?: string) => void;
}) {
  const { data, error, loading, retry } = useOpggRankings(filters);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: Metric; ascending: boolean }>({ key: "tierRank", ascending: true });
  const activeColumns = filters.mode === "arena" ? [...columns, ...arenaColumns] : columns;
  const activeSort = activeColumns.some((column) => column.key === sort.key) ? sort : { key: "tierRank" as const, ascending: true };
  const { key: sortKey, ascending } = activeSort;
  const rows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (data?.rows ?? []).filter((row) => {
      if (row.position !== position) return false;
      if (!query) return true;
      const builtin = builtinDraftChampion(row.id);
      return `${opggChampionName(row.id, championNames)} ${builtin ? fullChampionName(builtin) : ""} ${builtin?.alias ?? ""} ${row.id}`.toLocaleLowerCase().includes(query);
    }).sort((left, right) => compareMetric(left, right, sortKey, ascending) || compareMetric(left, right, "tierRank", true) || left.id - right.id);
  }, [data, position, search, championNames, sortKey, ascending]);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  return <>
    <section className="opgg-assistant-card opgg-ranking-board">
      <header className="opgg-ranking-board__toolbar">
        <h2>英雄榜</h2>
        <input type="search" aria-label="搜索榜单英雄" placeholder="搜索英雄名称或英文名" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}/>
      </header>
      {loading ? <OpggSkeleton label="正在加载 OP.GG 英雄榜"/> : error ? <OpggErrorState message={error} onRetry={retry}/> : !rows.length ? <OpggEmptyState title={search.trim() ? "榜单中没有匹配的英雄" : "当前筛选暂无英雄数据"}/> : <>
        <div className="opgg-ranking-board__table-wrap" tabIndex={0} role="region" aria-label="OP.GG 英雄排名表格">
          <table aria-label="OP.GG 英雄榜">
            <thead><tr><th scope="col">英雄</th>{activeColumns.map((column) => <th key={column.key} scope="col" aria-sort={sortKey === column.key ? ascending ? "ascending" : "descending" : undefined}>
              <button type="button" onClick={() => { setSort({ key: column.key, ascending: sortKey === column.key ? !ascending : Boolean(column.ascending) }); setPage(1); }}>{column.label}{sortKey === column.key && <span aria-hidden="true"> {ascending ? "↑" : "↓"}</span>}</button>
            </th>)}</tr></thead>
            <tbody>{rows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((row) => <tr key={row.id}>
              <th scope="row"><button className="opgg-ranking-board__champion" type="button" onClick={() => onSelect(row.id, data?.meta.freshness === "stale-cache" ? data.meta.version : undefined)}><ChampionAssetImage id={row.id} alt=""/>{opggChampionName(row.id, championNames)}</button></th>
              {activeColumns.map((column) => <td key={column.key} data-tier={column.key === "tier" ? row.tier ?? undefined : undefined}>{column.format(row[column.key])}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        <nav className="opgg-ranking-board__pages" aria-label="英雄榜分页">
          <span>共 {rows.length} 位英雄</span>
          <button type="button" className="opgg-assistant-action" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>上一页</button>
          <span>{currentPage} / {pageCount}</span>
          <button type="button" className="opgg-assistant-action" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>下一页</button>
        </nav>
      </>}
    </section>
    {data && <OpggSourceBar meta={data.meta}/>}
  </>;
}
