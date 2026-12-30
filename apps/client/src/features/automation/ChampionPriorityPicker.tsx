import { useMemo, useState } from "react";
import {
  builtinDraftChampion,
  builtinDraftChampions,
  filterDraftChampions,
  fullChampionName,
} from "../draft-champions/championCatalogue";

export function ChampionPriorityPicker({
  label,
  championIds,
  disabled,
  onChange,
}: {
  label: string;
  championIds: number[];
  disabled?: boolean;
  onChange: (nextIds: number[]) => void;
}) {
  const [search, setSearch] = useState("");
  const suggestions = useMemo(() => {
    if (!search.trim()) return [];
    const selected = new Set(championIds);
    return filterDraftChampions(builtinDraftChampions, "ALL", search)
      .filter((champ) => !selected.has(champ.id))
      .slice(0, 8);
  }, [search, championIds]);

  function addChampion(id: number) {
    if (championIds.includes(id) || championIds.length >= 20) return;
    onChange([...championIds, id]);
    setSearch("");
  }

  function removeChampion(id: number) {
    onChange(championIds.filter((item) => item !== id));
  }

  function moveChampion(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= championIds.length) return;
    const next = [...championIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  }

  return (
    <div className="automation-picker">
      <div className="automation-picker-search">
        <input
          type="search"
          className="automation-input"
          aria-label={label}
          value={search}
          disabled={disabled || championIds.length >= 20}
          placeholder={championIds.length >= 20 ? "已达上限 20 位英雄" : `搜索并添加${label}（中文名 / 英文名 / ID）`}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {suggestions.length > 0 && (
        <div className="automation-picker-suggestions" role="listbox" aria-label={`${label}候选`}>
          {suggestions.map((champ) => (
            <button
              key={champ.id}
              type="button"
              className="automation-picker-suggestion"
              disabled={disabled}
              onClick={() => addChampion(champ.id)}
            >
              <span>{fullChampionName(champ)}</span>
              <small>#{champ.id}</small>
            </button>
          ))}
        </div>
      )}

      {championIds.length === 0 ? (
        <p className="automation-picker-empty">未配置优先英雄，按从左到右优先级依次匹配可用英雄。</p>
      ) : (
        <div className="automation-picker-list">
          {championIds.map((id, index) => {
            const champ = builtinDraftChampion(id);
            const title = champ ? champ.name : `英雄 #${id}`;
            return (
              <span className="automation-picker-pill" key={id}>
                <b className="automation-picker-rank">{index + 1}</b>
                <span>{title}</span>
                <button
                  type="button"
                  className="automation-picker-mini"
                  disabled={disabled || index === 0}
                  title="提高优先级"
                  aria-label={`提高 ${title} 优先级`}
                  onClick={() => moveChampion(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="automation-picker-mini"
                  disabled={disabled || index === championIds.length - 1}
                  title="降低优先级"
                  aria-label={`降低 ${title} 优先级`}
                  onClick={() => moveChampion(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="automation-picker-mini automation-picker-remove"
                  disabled={disabled}
                  title="移除"
                  aria-label={`移除 ${title}`}
                  onClick={() => removeChampion(id)}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
