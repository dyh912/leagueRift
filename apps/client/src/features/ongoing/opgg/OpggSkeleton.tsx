export function OpggSkeleton({ label }: { label: string }) {
  return <div className="opgg-assistant-skeleton" aria-live="polite"><div className="opgg-assistant-skeleton__line opgg-assistant-skeleton__line--wide"/><div className="opgg-assistant-skeleton__grid"><span/><span/><span/><span/></div><strong>{label}</strong></div>;
}
