import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChampionMasteryEntry } from "@leaguerift/game-bridge";
import { getPlayerChampionMastery } from "../../bridge";
import { championName } from "../../game-data";

export function formatMasteryPoints(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return new Intl.NumberFormat("en-US").format(Math.max(0, Math.round(value)));
}

function sortMasteryEntries(entries: ChampionMasteryEntry[]): ChampionMasteryEntry[] {
  return [...entries].sort((left, right) =>
    (right.championPoints - left.championPoints)
    || (right.championLevel - left.championLevel)
    || (left.championId - right.championId)
  );
}

function formatLastPlayTime(value: ChampionMasteryEntry["lastPlayTime"]): string {
  if (value == null) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
  });
}

function masterySearchText(
  entry: ChampionMasteryEntry,
  championNames?: ReadonlyMap<number, string>,
  championAliases?: ReadonlyMap<number, string>,
): string {
  return [
    entry.championId,
    championName(entry.championId, championNames),
    championAliases?.get(entry.championId),
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

export function PlayerChampionMasteryModal({
  open,
  puuid,
  score,
  fallbackEntries,
  championNames,
  championAliases,
  onClose,
}: {
  open: boolean;
  puuid?: string;
  score?: number;
  fallbackEntries: ChampionMasteryEntry[];
  championNames?: ReadonlyMap<number, string>;
  championAliases?: ReadonlyMap<number, string>;
  onClose: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [entries, setEntries] = useState<ChampionMasteryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) {
      setKeyword("");
      setError("");
      setLoading(false);
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setKeyword("");
    setError("");
    setEntries(sortMasteryEntries(fallbackEntries));

    if (!puuid || !("__TAURI_INTERNALS__" in window)) return;

    setLoading(true);
    getPlayerChampionMastery(puuid)
      .then((result) => {
        if (requestIdRef.current !== requestId) return;
        setEntries(sortMasteryEntries(result));
      })
      .catch((reason) => {
        if (requestIdRef.current !== requestId) return;
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (requestIdRef.current === requestId) setLoading(false);
      });
  }, [fallbackEntries, open, puuid]);

  const filteredEntries = useMemo(() => {
    const query = keyword.trim().toLocaleLowerCase();
    if (!query) return entries;
    return entries.filter((entry) =>
      masterySearchText(entry, championNames, championAliases).includes(query)
    );
  }, [championAliases, championNames, entries, keyword]);

  if (!open || typeof document === "undefined") return null;

  const portalTarget = document.querySelector(".match-history-page") ?? document.body;
  return createPortal(
    <div className="match-player-mastery-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="match-player-mastery-modal"
        role="dialog"
        aria-modal="true"
        aria-label="全部英雄点数"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="match-player-mastery-modal-head">
          <div>
            <strong>全部英雄点数</strong>
            <span>
              总分 {formatMasteryPoints(score)}
              {entries.length ? ` · ${filteredEntries.length} / ${entries.length} 个英雄` : ""}
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭英雄点数弹窗">×</button>
        </header>

        <label className="match-player-mastery-modal-search">
          <span>筛选</span>
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="英雄名 / 别名 / ID"
          />
        </label>

        {loading && !entries.length && <div className="match-player-mastery-modal-state">正在加载英雄点数...</div>}
        {error && <div className="match-player-mastery-modal-state error">全量英雄点数加载失败，已保留当前 Top 8。</div>}
        {!loading && !filteredEntries.length && <div className="match-player-mastery-modal-state">暂无匹配的英雄点数数据</div>}

        {filteredEntries.length > 0 && <div className="match-player-mastery-modal-list">
          {filteredEntries.map((entry) => {
            const name = championName(entry.championId, championNames);
            const lastPlayTime = formatLastPlayTime(entry.lastPlayTime);
            const hasProgress = typeof entry.championPointsSinceLastLevel === "number"
              || typeof entry.championPointsUntilNextLevel === "number";
            return <article className="match-player-mastery-modal-row" key={entry.championId}>
              <ChampionAssetImage id={entry.championId} loading="lazy" decoding="async" alt=""/>
              <div className="match-player-mastery-modal-main">
                <div>
                  <strong>{name}</strong>
                  {entry.highestGrade && <small>最高 {entry.highestGrade}</small>}
                </div>
                <p>
                  {lastPlayTime && <span>{lastPlayTime}</span>}
                  {hasProgress && <span>
                    进度 {formatMasteryPoints(entry.championPointsSinceLastLevel ?? 0)} / +{formatMasteryPoints(entry.championPointsUntilNextLevel ?? 0)}
                  </span>}
                  {typeof entry.tokensEarned === "number" && <span>{entry.tokensEarned} 枚代币</span>}
                </p>
              </div>
              <div className="match-player-mastery-modal-points">
                <strong>{entry.championLevel} 级</strong>
                <span>{formatMasteryPoints(entry.championPoints)}</span>
              </div>
            </article>;
          })}
        </div>}
      </section>
    </div>,
    portalTarget,
  );
}
