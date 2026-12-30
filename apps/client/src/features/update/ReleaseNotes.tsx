import { lazy, memo, Suspense } from "react";
import { normalizeReleaseNotes } from "./releaseNotesFormat";
import "./ReleaseNotes.css";

const Markdown = lazy(() => import("./ReleaseNotesMarkdown"));

export const ReleaseNotes = memo(function ReleaseNotes({ notes }: { notes: string }) {
  return <Suspense fallback={<div className="release-notes-markdown" aria-busy="true">
    <pre className="release-notes-fallback">{normalizeReleaseNotes(notes)}</pre>
  </div>}>
    <Markdown notes={notes} />
  </Suspense>;
});
