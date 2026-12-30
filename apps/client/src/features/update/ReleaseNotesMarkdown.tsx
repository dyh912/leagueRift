import { memo } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { normalizeReleaseNotes, releaseNotesUrl } from "./releaseNotesFormat";

export default memo(function ReleaseNotesMarkdown({ notes }: { notes: string }) {
  return <div className="release-notes-markdown">
    <Markdown remarkPlugins={[remarkGfm]} skipHtml urlTransform={releaseNotesUrl} components={{
      a: ({ href, children }) => href
        ? <a href={href} target={href.startsWith("#") ? undefined : "_blank"} rel="noopener noreferrer">{children}</a>
        : <span>{children}</span>,
      img: ({ alt }) => <span className="release-notes-image-label">{alt}</span>,
      table: ({ children }) => <div className="release-notes-table"><table>{children}</table></div>,
    }}>{normalizeReleaseNotes(notes)}</Markdown>
  </div>;
});
