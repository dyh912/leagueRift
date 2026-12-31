import { useMemo, useState } from "react";
import { UiSelect } from "../../../ui/UiSelect";
import { builtinDraftChampions, fullChampionName } from "../../draft-champions/championCatalogue";

export function OpggChampionPicker({ championId, championNames, onSelect }: {
  championId: number;
  championNames?: ReadonlyMap<number, string>;
  onSelect: (championId: number) => void;
}) {
  const [search, setSearch] = useState("");
  const champions = useMemo(() => {
    const entries = new Map(builtinDraftChampions.map((champion) => [champion.id, { name: champion.name, terms: `${fullChampionName(champion)} ${champion.alias}` }]));
    for (const [id, name] of championNames ?? []) {
      if (id > 0) entries.set(id, { name, terms: entries.get(id)?.terms ?? "" });
    }
    return [...entries].sort(([, left], [, right]) => left.name.localeCompare(right.name, "zh-CN"));
  }, [championNames]);
  const query = search.trim().toLocaleLowerCase();
  const options = champions.filter(([id, champion]) => `${champion.name} ${champion.terms} ${id}`.toLocaleLowerCase().includes(query))
    .map(([id, champion]) => ({ value: String(id), label: champion.name }));
  return <div className="opgg-assistant-champion-picker">
    <input type="search" value={search} aria-label="筛选可选英雄" placeholder="搜索英雄名称或英文名" onChange={(event) => setSearch(event.target.value)}/>
    <UiSelect ariaLabel="查看英雄" value={String(championId)} options={options} disabled={!options.length} placeholder={options.length ? "选择英雄" : "没有匹配的英雄"} onChange={(value) => { onSelect(Number(value)); setSearch(""); }}/>
  </div>;
}
