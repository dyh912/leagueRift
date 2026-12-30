import { ChampionAssetImage } from "../../game-data/LolAssetImage";
import type { MatchCoreDetail, MatchDetail, PerkMetadata } from "@leaguerift/game-bridge";
import { normalizeClassicParticipant } from "../classic/model/normalizeClassicParticipant";
import { normalizeClassicRunes, runeTree } from "../classic/model/normalizeClassicRunes";
import { number, playerRiotId, type DetailPlayer } from "./MatchDetailShared";

export { runeMetricDefinitions, runeMetrics, runeMetricValue } from "../../game-data/perks/runeMetrics";
import { runeMetrics, runeMetricValue } from "../../game-data/perks/runeMetrics";
import { PerkDisplay } from "../../game-data/display/PerkDisplay";
import { showOrdinaryPerks } from "../../game-data/display/gameDataModeRules";
import { readArenaAugmentIds } from "../arena/resolveArenaAugments";
import { ArenaAugmentStrip } from "../arena/ArenaAugmentStrip";
import { detailMatchPositionContext } from "./MatchDetailShared";
export function runeTreeLabel(tree: ReturnType<typeof runeTree>): string {
  return {
    precision: "精密",
    domination: "主宰",
    sorcery: "巫术",
    resolve: "坚决",
    inspiration: "启迪",
    unknown: "未知符文系",
  }[tree];
}

export function runeStyleLabel(styleId: number, fallback: ReturnType<typeof runeTree>): string {
  const tree = runeTree(undefined, styleId);
  return runeTreeLabel(tree === "unknown" ? fallback : tree);
}

export function RunesView({ detail, participants, perks }: { detail: MatchCoreDetail | MatchDetail; participants: DetailPlayer[]; perks: ReadonlyMap<number, PerkMetadata> }) {
  return <div className="runes-grid">{participants.map((player) => {
    const normalized = normalizeClassicRunes(player, perks);
    const normalizedParticipant = normalizeClassicParticipant(player);
    const augmentIds = readArenaAugmentIds(player);
    const selected = showOrdinaryPerks(detailMatchPositionContext(detail), augmentIds) ? normalized.selected : [];
    const primaryTree = normalized.primary[0]?.tree ?? runeTree(undefined, normalized.primaryStyleId);
    const secondaryTree = normalized.secondary[0]?.tree ?? runeTree(undefined, normalized.subStyleId);
    const renderRune = ({ id, perk, values, tree }: typeof selected[number]) => {
      const metrics = runeMetrics(id, values);
      return <div className={`rune-entry ${tree}`} key={id}>
        <PerkDisplay id={id} metadata={perk} values={values} styleLabel={runeTreeLabel(tree)}/>
        <div>
          <strong>{perk?.name || `符文 ${id}`}</strong>
          {metrics.length
            ? <ul className="rune-metrics">{metrics.map((metric) =>
              <li className={metric.highlight ? "highlight" : ""} key={metric.key}><span>{metric.label}：</span><b>{runeMetricValue(metric)}</b></li>,
            )}</ul>
            : <p className="rune-no-stats">本局未触发可统计效果</p>}
        </div>
      </div>;
    };
    return <article className="rune-player-card" key={number(player.participantId)}>
      <header>
        <ChampionAssetImage id={normalizedParticipant.championId} alt=""/>
        <div><strong>{normalizedParticipant.riotId || playerRiotId(player)}</strong><span>{selected.length ? `${selected.length} 个符文` : "该模式未使用常规符文"}</span></div>
        {selected.length > 0 && <div className="rune-header-icons">{selected.slice(0, 3).map(({ id, perk }) =>
          <PerkDisplay id={id} metadata={perk} key={id}/>,
        )}</div>}
      </header>
      {selected.length ? <>
        <div className="build-label">主系 · {runeStyleLabel(normalized.primaryStyleId, primaryTree)}</div>
        <div className="rune-list">{selected.filter((rune) => rune.slot < 4).map(renderRune)}</div>
        <div className="build-label">副系 · {runeStyleLabel(normalized.subStyleId, secondaryTree)}</div>
        <div className="rune-list">{selected.filter((rune) => rune.slot >= 4).map(renderRune)}</div>
        <div className="build-label">属性碎片</div>
        {normalized.statShards.available
          ? <div className="rune-shards">{[normalized.statShards.offense, normalized.statShards.flex, normalized.statShards.defense].filter(Boolean).map((id, index) => <PerkDisplay id={id} key={`${id}-${index}`}/>)}</div>
          : <p className="data-unavailable">属性碎片数据未返回</p>}
      </> : augmentIds.length ? <ArenaAugmentStrip augmentIds={augmentIds} size="detail"/> : <p className="data-unavailable">该场未返回常规符文数据。</p>}
    </article>;
  })}</div>;
}
