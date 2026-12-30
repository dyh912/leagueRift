import type { MatchHighlightTag, MatchHighlightTagKind } from "@leaguerift/game-bridge";

export type { MatchHighlightTag, MatchHighlightTagKind };
export type MatchHighlightTagTone =
  | "rose" | "red" | "slate" | "emerald" | "stone" | "sky"
  | "indigo" | "amber" | "lime" | "orange" | "violet"
  | "cyan" | "purple" | "fuchsia";

export interface MatchHighlightTagView {
  label: string;
  content?: string;
  tone: MatchHighlightTagTone;
  best: boolean;
}
