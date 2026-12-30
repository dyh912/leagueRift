import { ChampionAssetImage } from "../game-data/LolAssetImage";
import { useMemo, useState } from "react";
import type { AccountAssets, ChampionMasterySummary, PlayerAssetSummary, PlayerAssetsErrorCode, PlayerAssetsStatus } from "@leaguerift/game-bridge";
import { championName } from "../../game-data";
import { formatMasteryPoints, PlayerChampionMasteryModal } from "./PlayerChampionMasteryModal";
import { Button, Stat } from "../../ui/primitives";
import "./PlayerCollectionCards.css";

const assetRows: Array<[string, keyof PlayerAssetSummary]> = [
  ["英雄", "champions"],
  ["皮肤", "championSkins"],
  ["炫彩皮肤", "chromaSkins"],
  ["守卫皮肤", "wardSkins"],
  ["召唤师图标", "summonerIcons"],
  ["表情", "emotes"],
];

function hasAssets(assets?: PlayerAssetSummary): boolean {
  return Boolean(assets && assetRows.some(([, key]) => typeof assets[key] === "number"));
}

function formatNumber(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return new Intl.NumberFormat("zh-CN").format(Math.max(0, Math.round(value)));
}

export function playerAssetSummaryFromAccountAssets(assets?: AccountAssets, puuid = "current"): PlayerAssetSummary | undefined {
  if (!assets) return undefined;
  return {
    puuid,
    champions: assets.champions ?? null,
    championSkins: assets.skins ?? null,
    chromaSkins: assets.chromas ?? null,
    wardSkins: assets.wardSkins ?? null,
    summonerIcons: assets.profileIcons ?? null,
    emotes: assets.emotes ?? null,
  };
}

function assetStateMessage(status: PlayerAssetsStatus, errorCode?: PlayerAssetsErrorCode): string {
  if (status === "waiting-token") return "正在等待英雄联盟客户端授权…";
  if (errorCode === "TOKEN_EXPIRED") return "客户端授权已过期，正在等待重新连接…";
  if (errorCode === "REQUEST_REJECTED") return "服务拒绝了本次资产查询。";
  if (errorCode === "RATE_LIMITED") return "查询过于频繁，请稍后再试。";
  if (errorCode === "SGP_SERVER_UNAVAILABLE") return "该大区暂不支持资产查询。";
  if (errorCode === "ASSETS_UNAVAILABLE") return "该玩家资产暂不可用。";
  if (errorCode === "SERVICE_UNAVAILABLE") return "资产服务暂不可用，请稍后重试。";
  return "客户端暂未返回资产数据。";
}

export function PlayerAssetsSummary({
  summary,
  status = "success",
  errorCode,
  emptyMessage = "客户端暂未返回资产数据",
  onRefresh,
}: {
  summary?: PlayerAssetSummary;
  status?: PlayerAssetsStatus;
  errorCode?: PlayerAssetsErrorCode;
  emptyMessage?: string;
  onRefresh?: () => void;
}) {
  const available = hasAssets(summary);
  const loading = status === "idle" || status === "loading";
  const message = status === "success" ? emptyMessage : assetStateMessage(status, errorCode);
  return <section className={`match-side-card match-player-assets-card ${loading ? "loading" : ""}`}>
    <h3>资产{onRefresh && !loading && <Button variant="ghost" size="sm" onClick={onRefresh}>刷新</Button>}</h3>
    {available || loading
      ? <div className="match-player-asset-grid">
        {assetRows.map(([label, key]) => <Stat key={key} label={label} value={loading && !available ? "..." : formatNumber(summary?.[key] as number | null | undefined)}/>)}
      </div>
      : <p className="match-player-card-empty">{message}</p>}
  </section>;
}

export function PlayerChampionMasteryCard({
  mastery,
  puuid,
  championNames,
  championAliases,
  loading = false,
  isCrossRegion = false,
  emptyMessage = "暂无英雄点数数据",
}: {
  mastery?: ChampionMasterySummary;
  puuid?: string;
  championNames?: ReadonlyMap<number, string>;
  championAliases?: ReadonlyMap<number, string>;
  loading?: boolean;
  isCrossRegion?: boolean;
  emptyMessage?: string;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const topChampions = mastery?.topChampions ?? [];
  const topRows = useMemo(() => topChampions.slice(0, 8), [topChampions]);
  const available = topChampions.length > 0 || typeof mastery?.score === "number";
  const masteryRows: Array<ChampionMasterySummary["topChampions"][number] | undefined> =
    loading && !topRows.length ? Array.from({ length: 4 }, () => undefined) : topRows;

  if (isCrossRegion) return null;
  if (!available && !loading) return null;

  return <section className={`match-side-card match-player-mastery-card ${loading ? "loading" : ""}`}>
    <div className="match-player-mastery-header">
      <h3>英雄点数</h3>
      {topRows.length > 0 && <Button variant="ghost" size="sm" onClick={() => setModalOpen(true)}>查看更多</Button>}
    </div>
    {available || loading
      ? <>
        <div className="match-player-mastery-score">
          总分 {loading && !available ? "..." : formatMasteryPoints(mastery?.score)}
        </div>
        <div className="match-player-mastery-list">
          {masteryRows.map((entry, index) => {
            if (!entry) {
              return <div className="match-player-mastery-row skeleton" key={index}>
                <i/>
                <span><strong/><small/></span>
                <b><small/><strong/></b>
              </div>;
            }
            const name = championName(entry.championId, championNames);
            return <div className="match-player-mastery-row" key={entry.championId}>
              <ChampionAssetImage id={entry.championId} loading="lazy" decoding="async" alt=""/>
              <span>
                <strong>{name}</strong>
                <small>{entry.championLevel} 级</small>
              </span>
              <b>
                <small>英雄点数</small>
                <strong>{formatMasteryPoints(entry.championPoints)}</strong>
              </b>
            </div>;
          })}
        </div>
        <PlayerChampionMasteryModal
          open={modalOpen}
          puuid={puuid}
          score={mastery?.score}
          fallbackEntries={topRows}
          championNames={championNames}
          championAliases={championAliases}
          onClose={() => setModalOpen(false)}
        />
      </>
      : <p className="match-player-card-empty">{emptyMessage}</p>}
  </section>;
}
