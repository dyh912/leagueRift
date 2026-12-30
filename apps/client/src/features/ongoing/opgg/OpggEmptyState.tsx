export function OpggEmptyState({ title, detail }: { title: string; detail?: string }) {
  return <div className="opgg-assistant-state opgg-assistant-state--empty"><strong>{title}</strong>{detail && <span>{detail}</span>}</div>;
}
