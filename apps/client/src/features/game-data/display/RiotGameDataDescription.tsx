import { Fragment, type ReactNode } from "react";
import type { RichDescriptionNode, RichGameDataDescription } from "./richDescription";

function renderNode(node: RichDescriptionNode, key: number): ReactNode {
  const children = node.children?.map(renderNode);
  switch (node.semantic) {
    case "text": return <Fragment key={key}>{node.text}</Fragment>;
    case "break": return <br key={key}/>;
    case "rule": return <hr key={key}/>;
    case "paragraph": return <div className="gd-rich-paragraph" key={key}>{children}</div>;
    case "list": return <ul key={key}>{children}</ul>;
    case "listItem": return <div className="gd-rich-list-item" key={key}>{children}</div>;
    case "stats": return <div className="gd-rich-stats" key={key}><strong>基础属性</strong><br/>{children}</div>;
    case "strong": return <strong key={key}>{children}</strong>;
    case "italic": return <em className="gd-rich-italic" key={key}>{children}</em>;
    case "font-color": return <span className="gd-rich-font-color" style={node.color ? { color: node.color } : undefined} key={key}>{children}</span>;
    default: return <span className={`gd-rich-${node.semantic}`} key={key}>{children}</span>;
  }
}
export function RiotGameDataDescription({ description, unavailableText }: { description?: RichGameDataDescription; unavailableText?: string }) {
  return <div className="gd-rich-description">{description?.nodes.map(renderNode) ?? unavailableText ?? "暂无详细说明。"}</div>;
}
