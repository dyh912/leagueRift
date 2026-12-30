import { reportUnresolvedToken } from "../gameData.diagnostics";

export type RichDescriptionSemantic = "text" | "break" | "paragraph" | "list" | "listItem" | "strong" | "keyword" | "stats" | "active" | "passive" | "number" | "rule";
export interface RichDescriptionNode {
  semantic: RichDescriptionSemantic;
  text?: string;
  children?: RichDescriptionNode[];
}
export interface RichGameDataDescription {
  nodes: RichDescriptionNode[];
  unresolvedTokens: string[];
}
const semantics: Record<string, RichDescriptionSemantic> = {
  br: "break", p: "paragraph", div: "paragraph", ul: "list", ol: "list", li: "listItem",
  b: "strong", strong: "strong", keyword: "keyword", "lol-uikit-tooltipped-keyword": "keyword",
  stats: "stats", active: "active", passive: "passive", attention: "number",
  physicaldamage: "number", magicdamage: "number", truedamage: "number", healing: "number",
  scalead: "number", scaleap: "number", scalehealth: "number", scalemana: "number",
  scalelevel: "number", speed: "number", status: "keyword", rules: "paragraph", hr: "rule",
};

/** 仅执行惰性 DOM 解析，任何源节点、属性、URL 或样式都不会直接进入 React。 */
export function parseRiotDescription(raw?: string, context?: string, tokens: Record<string, string | number> = {}): RichGameDataDescription | undefined {
  if (!raw?.trim()) return undefined;
  const unresolvedTokens: string[] = [];
  const source = raw.replace(/@([^@]+)@/g, (_, token: string) => {
    if (Object.prototype.hasOwnProperty.call(tokens, token)) return String(tokens[token]).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    unresolvedTokens.push(token);
    reportUnresolvedToken(token, context);
    return `〔${token}：数值待解析〕`;
  });
  if (typeof DOMParser === "undefined") return { nodes: [{ semantic: "text", text: source }], unresolvedTokens };
  const doc = new DOMParser().parseFromString(source, "text/html");
  const convert = (node: Node): RichDescriptionNode[] => {
    if (node.nodeType === 3) return [{ semantic: "text", text: node.textContent ?? "" }];
    if (node.nodeType !== 1) return [];
    const tag = (node as Element).tagName.toLowerCase();
    if (["script", "style", "iframe", "object", "embed"].includes(tag)) return [];
    const children = Array.from(node.childNodes).flatMap(convert);
    const semantic = semantics[tag];
    return semantic ? [{ semantic, children }] : children;
  };
  return { nodes: Array.from(doc.body.childNodes).flatMap(convert), unresolvedTokens: [...new Set(unresolvedTokens)] };
}

export function richDescriptionText(description?: RichGameDataDescription): string {
  const text = (nodes: RichDescriptionNode[]): string => nodes.map((node) => {
    if (node.semantic === "text") return node.text ?? "";
    if (node.semantic === "break" || node.semantic === "rule") return "\n";
    const content = text(node.children ?? []);
    return ["paragraph", "stats", "list", "listItem"].includes(node.semantic) ? `${content}\n` : content;
  }).join("");
  return text(description?.nodes ?? []).trim();
}
