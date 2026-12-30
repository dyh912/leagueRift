import { useState } from "react";
import { builtinDraftChampion, fullChampionName } from "./championCatalogue";
import "./DraftChampionPicker.css";

const bundledPortraits = import.meta.glob<string>("./data/portraits/*.png", { eager: true, query: "?url", import: "default" });
export function draftPortraitCandidates(id: number, alias?: string) {
  const bundled = bundledPortraits[`./data/portraits/${id}.png`];
  return [...new Set([
    bundled,
    `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/${id}.png`,
    alias && /^[A-Za-z][A-Za-z0-9]*$/.test(alias) ? `https://game.gtimg.cn/images/lol/act/img/champion/${alias}.png` : undefined,
  ].filter((url): url is string => Boolean(url)))];
}
export function DraftChampionPortrait({ championId, size = 42, title, alias, retryRevision = 0, onExhausted }: {
  championId: number; size?: number; title?: string; alias?: string; retryRevision?: number; onExhausted?: () => void;
}) {
  const champion = builtinDraftChampion(championId);
  const candidates = draftPortraitCandidates(championId, alias ?? champion?.alias);
  const name = title ?? (champion ? fullChampionName(champion) : `英雄 ${championId}`);
  return <Portrait key={`${championId}/${retryRevision}/${candidates.join("|")}`} candidates={candidates} size={size} name={name} onExhausted={onExhausted}/>;
}
function Portrait({ candidates, size, name, onExhausted }: { candidates: string[]; size: number; name: string; onExhausted?: () => void }) {
  const [index, setIndex] = useState(0);
  if (index >= candidates.length) return <span className="draft-champion-portrait draft-champion-portrait--failed" style={{ width: size, height: size }} role="img" aria-label={`${name}图片加载失败`}>图片<br/>加载失败</span>;
  return <img key={candidates[index]} className="draft-champion-portrait" src={candidates[index]} alt={name} title={name} width={size} height={size} loading="lazy" decoding="async" draggable={false}
    onError={() => { if (index === candidates.length - 1) onExhausted?.(); setIndex(index + 1); }}/>;
}
