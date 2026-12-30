import { useRef, useState } from "react";
import { categoryMeta, type SettingsCategory } from "./settingsCategories";
import { searchSettings } from "./settingsSearchIndex";
import { LeagueRiftIcon } from "../../ui/LeagueRiftIcon";

export function SettingsSearch({ desktop, signedIn, masked, localOnly = false, select }: {
  desktop: boolean; signedIn: boolean; masked: boolean; localOnly?: boolean; select: (id: SettingsCategory, title: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = searchSettings(query, desktop, signedIn, masked, localOnly);
  const expanded = Boolean(query.trim());
  function pick(i: number) {
    const item = results[i];
    if (item) { setQuery(""); setIndex(0); select(item.id, item.title); }
  }
  return <div className="settings-find" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) { setQuery(""); setIndex(0); }
  }}>
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.75"/><path d="m13 13 4.5 4.5"/>
    </svg>
    <input ref={input} role="combobox" aria-label="搜索设置" aria-controls="settings-results" aria-expanded={expanded}
      aria-activedescendant={expanded && results[index] ? "setting-option-" + index : undefined}
      placeholder="搜索设置" value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }}
      onKeyDown={event => {
        if (!expanded || event.nativeEvent.isComposing) return;
        if (event.key === "Escape") { event.stopPropagation(); setQuery(""); }
        if (event.key === "Enter") { event.preventDefault(); pick(index); }
        if (results.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
          event.preventDefault();
          const next = (index + (event.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
          setIndex(next);
          document.getElementById("setting-option-" + next)?.scrollIntoView?.({ block: "nearest" });
        }
      }}/>
    {expanded ? <button type="button" aria-label="清空搜索" onClick={() => { setQuery(""); input.current?.focus(); }}>×</button> : <kbd>Ctrl K</kbd>}
    {expanded && <div className="settings-find-results" id="settings-results" role="listbox" aria-label="匹配的设置">
      {results.map((item, i) => <button type="button" tabIndex={-1} role="option" id={"setting-option-" + i}
        aria-selected={index === i} key={item.id + item.title} onMouseDown={event => event.preventDefault()}
        onClick={() => pick(i)}>
        <LeagueRiftIcon name={categoryMeta[item.id].icon} size={14}/>
        <span>{item.title}</span><small>{item.label}</small>
      </button>)}
      {!results.length && <p role="status">未找到相关设置，试试“更新”或“缓存”</p>}
    </div>}
  </div>;
}
