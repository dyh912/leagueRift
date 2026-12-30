import { useEffect, useState } from "react";
import { RiotIdCopyIcon } from "../shared/RiotIdCopyIcon";

export function CopyRiotIdButton({
  gameName,
  tagLine,
}: {
  gameName: string;
  tagLine?: string;
}) {
  const [copied, setCopied] = useState(false);
  const riotId = `${gameName}${tagLine ? `#${tagLine}` : ""}`;

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return <button
    type="button"
    className={`copy-riot-id ${copied ? "copied" : ""}`}
    title={copied ? "已复制完整名称" : `复制 ${riotId}`}
    aria-label={copied ? "已复制完整名称" : `复制完整名称 ${riotId}`}
    onClick={(event) => {
      event.stopPropagation();
      void navigator.clipboard.writeText(riotId).then(() => setCopied(true));
    }}
  ><RiotIdCopyIcon copied={copied}/></button>;
}
