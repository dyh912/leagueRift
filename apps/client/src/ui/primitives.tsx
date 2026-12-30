import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

type ClassNameProps = { className?: string; children?: ReactNode };

function classes(...values: Array<string | false | undefined>) {
  return values.filter(Boolean).join(" ");
}

export function PageContainer({ className, children }: ClassNameProps) {
  return <div className={classes("ui-page-container", className)}>{children}</div>;
}

export function PageHeader({ title, description, actions, className }: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return <header className={classes("ui-page-header", className)}>
    <div className="ui-page-header-copy">
      <h1 className="ui-page-header-title">{title}</h1>
      {description && <p className="ui-page-header-description">{description}</p>}
    </div>
    {actions && <div className="ui-page-header-actions">{actions}</div>}
  </header>;
}

export function PageSection({ title, actions, className, children }: ClassNameProps & { title?: ReactNode; actions?: ReactNode }) {
  return <section className={classes("ui-page-section", className)}>
    {(title || actions) && <header className="ui-page-section-header">
      {title && <h2 className="ui-page-section-title">{title}</h2>}
      {actions}
    </header>}
    {children}
  </section>;
}

export function ContentCard({ variant = "default", className, children, ...props }: ClassNameProps & HTMLAttributes<HTMLElement> & {
  variant?: "default" | "interactive" | "flat" | "selected";
}) {
  return <section className={classes("ui-card", `ui-card-${variant}`, className)} {...props}>{children}</section>;
}

export function ScrollArea({ className, children, ...props }: ClassNameProps & HTMLAttributes<HTMLDivElement>) {
  return <div className={classes("ui-scroll-area", className)} {...props}>{children}</div>;
}

export function Button({ variant = "secondary", size = "md", className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}) {
  return <button className={classes("ui-button", `ui-button-${variant}`, `ui-button-${size}`, className)} {...props}>{children}</button>;
}

export function IconButton({ label, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button className={classes("ui-icon-button", className)} aria-label={label} title={label} {...props}>{children}</button>;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={classes("ui-input", className)} {...props}/>;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={classes("ui-select", className)} {...props}>{children}</select>;
}

export function Tabs({ items, value, onChange, variant = "underline", className }: {
  items: Array<{ value: string; label: ReactNode; disabled?: boolean }>;
  value: string;
  onChange: (value: string) => void;
  variant?: "underline" | "pill" | "segment";
  className?: string;
}) {
  return <nav className={classes("ui-tabs", `ui-tabs-${variant}`, className)} role="tablist">
    {items.map((item) => <button
      type="button"
      role="tab"
      aria-selected={item.value === value}
      className={item.value === value ? "active" : undefined}
      disabled={item.disabled}
      onClick={() => onChange(item.value)}
      key={item.value}
    >{item.label}</button>)}
  </nav>;
}

export function Badge({ tone = "neutral", className, children }: ClassNameProps & {
  tone?: "neutral" | "success" | "danger" | "info" | "warning";
}) {
  return <span className={classes("ui-badge", `ui-badge-${tone}`, className)}>{children}</span>;
}

export function Avatar({ size = 40, src, alt = "", className, children }: ClassNameProps & {
  size?: 32 | 40 | 48 | 64;
  src?: string;
  alt?: string;
}) {
  return <span className={classes("ui-avatar", className)} style={{ "--ui-avatar-size": `${size}px` } as CSSProperties}>
    {src ? <img src={src} alt={alt}/> : children}
  </span>;
}

export function HeroIcon({ size = 40, src, alt = "", className }: { size?: 32 | 40 | 48 | 56; src: string; alt?: string; className?: string }) {
  return <img className={classes("ui-hero-icon", className)} style={{ "--ui-icon-size": `${size}px` } as CSSProperties} src={src} alt={alt}/>;
}

export function ItemIcon({ size = 24, src, alt = "", className }: { size?: 20 | 24 | 28 | 32; src?: string; alt?: string; className?: string }) {
  return src ? <img className={classes("ui-item-icon", className)} style={{ "--ui-icon-size": `${size}px` } as CSSProperties} src={src} alt={alt}/> : <i className={classes("ui-item-icon", "ui-item-icon-empty", className)} style={{ "--ui-icon-size": `${size}px` } as CSSProperties}/>;
}

export function Stat({ label, value, change, className }: { label: ReactNode; value: ReactNode; change?: ReactNode; className?: string }) {
  return <div className={classes("ui-stat", className)}><span>{label}</span><strong>{value}</strong>{change && <small>{change}</small>}</div>;
}

export function Divider({ className }: { className?: string }) { return <hr className={classes("ui-divider", className)}/>; }

export function Tooltip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <span className={classes("ui-tooltip", className)} data-tooltip={label}>{children}</span>;
}

export function Skeleton({ className, width, height }: { className?: string; width?: string; height?: string }) {
  return <i className={classes("ui-skeleton", className)} style={{ width, height }}/>;
}

export function EmptyState({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={classes("ui-state", "ui-empty-state", className)}><span className="ui-state-mark">○</span><strong>{title}</strong>{description && <p>{description}</p>}{action}</section>;
}

export function ErrorState({ title = "读取失败", description, action, className }: { title?: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return <section className={classes("ui-state", "ui-error-state", className)}><span className="ui-state-mark">!</span><strong>{title}</strong>{description && <p>{description}</p>}{action}</section>;
}
