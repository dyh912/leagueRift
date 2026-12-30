export function RiotIdCopyIcon({ copied = false }: { copied?: boolean }) {
  return copied
    ? <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="m3.25 8.2 3.05 3.05 6.45-6.5"/>
      </svg>
    : <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect x="5.25" y="5.25" width="7.5" height="7.5" rx="1.3"/>
        <path d="M10.75 5.25V4A1.75 1.75 0 0 0 9 2.25H4A1.75 1.75 0 0 0 2.25 4v5A1.75 1.75 0 0 0 4 10.75h1.25"/>
      </svg>;
}
