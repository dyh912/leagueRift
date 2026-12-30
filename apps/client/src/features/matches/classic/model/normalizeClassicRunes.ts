import type { PerkMetadata } from "@leaguerift/game-bridge";
import type { ClassicJson } from "./normalizeClassicParticipant";

export type ClassicRuneTree = "precision" | "domination" | "sorcery" | "resolve" | "inspiration" | "unknown";

export interface ClassicRuneViewModel {
  id: number;
  perk?: PerkMetadata;
  values: number[];
  tree: ClassicRuneTree;
  slot: number;
}

export interface ClassicStatShardsViewModel {
  offense: number;
  flex: number;
  defense: number;
  available: boolean;
}

export interface ClassicRunesViewModel {
  selected: ClassicRuneViewModel[];
  primary: ClassicRuneViewModel[];
  secondary: ClassicRuneViewModel[];
  primaryStyleId: number;
  subStyleId: number;
  statShards: ClassicStatShardsViewModel;
}

function object(value: unknown): ClassicJson {
  return value && typeof value === "object" && !Array.isArray(value) ? value as ClassicJson : {};
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function treeFromValue(value: unknown): ClassicRuneTree {
  const text = String(value ?? "").toLowerCase();
  if (text.includes("precision") || text.includes("精密")) return "precision";
  if (text.includes("domination") || text.includes("主宰")) return "domination";
  if (text.includes("sorcery") || text.includes("巫术")) return "sorcery";
  if (text.includes("resolve") || text.includes("坚决")) return "resolve";
  if (text.includes("inspiration") || text.includes("启迪") || text.includes("whimsy")) return "inspiration";
  return "unknown";
}

export function runeTree(perk?: PerkMetadata, id = 0): ClassicRuneTree {
  if (perk) {
    for (const value of [
      perk.styleId,
      perk.runeStyleId,
      perk.style,
      perk.tree,
      perk.iconPath,
      perk.name,
    ]) {
      const tree = treeFromValue(value);
      if (tree !== "unknown") return tree;
    }
  }
  // 旧版客户端不返回 style 字段；此处按数字前缀推断仅作兼容兜底，
  // 而非需要长期维护的单个符文 ID 枚举表。
  const prefix = Math.floor(id / 100) * 100;
  if (prefix === 8000 || prefix === 9000 || prefix === 9100) return "precision";
  if (prefix === 8100 || prefix === 9900) return "domination";
  if (prefix === 8200) return "sorcery";
  if (prefix === 8300) return "inspiration";
  if (prefix === 8400) return "resolve";
  return "unknown";
}

export function normalizeClassicRunes(
  participant: ClassicJson,
  perks: ReadonlyMap<number, PerkMetadata>,
): ClassicRunesViewModel {
  const stats = object(participant.stats);
  const selected = [0, 1, 2, 3, 4, 5].map((slot) => {
    const id = number(stats[`perk${slot}`]);
    const perk = id ? perks.get(id) : undefined;
    return {
      id,
      perk,
      values: [1, 2, 3].map((index) => number(stats[`perk${slot}Var${index}`])),
      tree: runeTree(perk, id),
      slot,
    } satisfies ClassicRuneViewModel;
  }).filter((rune) => rune.id > 0);
  const statPerks = object(stats.statPerks);
  const statShards = {
    offense: number(statPerks.offense) || number(stats.offense),
    flex: number(statPerks.flex) || number(stats.flex),
    defense: number(statPerks.defense) || number(stats.defense),
    available: Boolean(
      number(statPerks.offense) || number(statPerks.flex) || number(statPerks.defense)
      || number(stats.offense) || number(stats.flex) || number(stats.defense),
    ),
  };
  return {
    selected,
    primary: selected.filter((rune) => rune.slot < 4),
    secondary: selected.filter((rune) => rune.slot >= 4),
    primaryStyleId: number(stats.primaryStyleId) || number(stats.perkPrimaryStyle),
    subStyleId: number(stats.subStyleId) || number(stats.perkSubStyle),
    statShards,
  };
}
