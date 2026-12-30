/** 保留既有 Markdown 语法，同时兼容旧版本构建使用的项目符号格式。 */
export function normalizeReleaseNotes(notes: string): string {
  let text = notes.replace(/\r\n?/g, "\n");
  if (!text.includes("\n") && /^LeagueRift\s+v?\d+\.\d+\.\d+\s+•\s/.test(text)) {
    text = text.replace(/\s+•[ \t]*/g, "\n- ");
  }
  let fence: { marker: string; length: number } | undefined;
  return text.split("\n").map((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = { marker: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.marker && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      return line;
    }
    if (fence) return line;
    if (index === 0 && /^LeagueRift[ \t]+v?\d+\.\d+\.\d+[ \t]*$/.test(line)) return `## ${line.trim()}`;
    return line.replace(/^( {0,3})•[ \t]+/, "$1- ");
  }).join("\n");
}

export function releaseNotesUrl(value: string): string {
  if (value.startsWith("#")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
