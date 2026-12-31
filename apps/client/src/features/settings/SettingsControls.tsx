import { useState, type ReactNode } from "react";
import { UiSelect } from "../../ui/UiSelect";
import "./SettingsControls.css";

type SettingsTone = "ok" | "warn" | "danger" | "muted";

/**
 * 设置页共享基础组件。
 *
 * 每个设置分类统一由 `SettingsSection` 与 `SettingsRow` 组合渲染，
 * 从而让整个设置界面保持一致的行高、内边距与控件节奏，
 * 避免各页面各自膨胀出不同样式的卡片。
 */
export function SettingsSection({
  eyebrow,
  title,
  description,
  children,
  danger = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: ReactNode;
  danger?: boolean;
}) {
  return <section className={danger ? "settings-control-section danger" : "settings-control-section"}>
    <header className="settings-control-section-head">
      <div>
        {eyebrow ? <span className="settings-control-eyebrow">{eyebrow}</span> : null}
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
      </div>
    </header>
    <div className="settings-control-section-body">{children}</div>
  </section>;
}

/** 单条设置项：左侧展示标题与说明，右侧放置交互控件。 */
export function SettingsRow({
  title,
  description,
  children,
  stacked = false,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  /** 适用于需要占满整行宽度的控件，例如主题预览。 */
  stacked?: boolean;
}) {
  return <article className={stacked ? "settings-control-row stacked" : "settings-control-row"}>
    <div className="settings-control-row-copy">
      <strong>{title}</strong>
      {description ? <span>{description}</span> : null}
    </div>
    <div className="settings-control-row-control">{children}</div>
  </article>;
}

export function SettingsSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return <button
    type="button"
    className={checked ? "settings-control-switch active" : "settings-control-switch"}
    onClick={() => onChange(!checked)}
    disabled={disabled}
    aria-label={label}
    aria-pressed={checked}
  ><i/></button>;
}

/** 保留为嵌套设置弹窗共用的开关组件别名。 */
export const SettingsToggle = SettingsSwitch;

export function SettingsSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
}: {
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
}) {
  return <UiSelect
    className="settings-control-select"
    value={value}
    ariaLabel={label}
    disabled={disabled}
    options={options.map((option) => ({ value: option.id, label: option.label }))}
    onChange={(nextValue) => onChange(nextValue as T)}
  />;
}

export function SettingsStepper({
  value,
  min,
  max,
  step = 1,
  options,
  onChange,
  label,
  suffix = "",
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** 可选快捷预设值；中间数值仍可通过步进器调节。 */
  options?: readonly number[];
  onChange: (value: number) => void;
  label: string;
  suffix?: string;
}) {
  const safeValue = Number.isFinite(value) ? Math.max(min, Math.min(max, Math.trunc(value))) : min;
  const [draft, setDraft] = useState<string>();
  const commit = (next: number) => {
    setDraft(undefined);
    if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, Math.trunc(next))));
  };
  return <div className="settings-control-stepper">
    {options?.length ? <div className="settings-control-stepper-presets" role="group" aria-label={`${label}预设`}>
      {options.map((option) => <button
        type="button"
        className={option === safeValue ? "active" : ""}
        onClick={() => commit(option)}
        aria-pressed={option === safeValue}
        key={option}
      >{option}</button>)}
    </div> : null}
    <div className="settings-control-stepper-input">
      <button type="button" onClick={() => commit(safeValue - step)} disabled={safeValue <= min} aria-label={`${label}减少`}>-</button>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? safeValue}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => { if (draft) commit(Number(draft)); else setDraft(undefined); }}
        onKeyDown={event => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape" && draft !== undefined) { event.stopPropagation(); setDraft(undefined); }
        }}
        aria-label={label}
      />
      <button type="button" onClick={() => commit(safeValue + step)} disabled={safeValue >= max} aria-label={`${label}增加`}>+</button>
      {suffix ? <em>{suffix}</em> : null}
    </div>
  </div>;
}

export function SettingsRadioGroup<T extends string>({
  value,
  options,
  onChange,
  name,
  disabled = false,
}: {
  value: T;
  options: Array<{ id: T; label: string; description?: string }>;
  onChange: (value: T) => void;
  name: string;
  disabled?: boolean;
}) {
  return <div className="settings-control-radio-group" role="radiogroup">
    {options.map((option) => <label
      className={option.id === value ? "settings-control-radio-option active" : "settings-control-radio-option"}
      key={option.id}
    >
      <input
        type="radio"
        name={name}
        value={option.id}
        checked={option.id === value}
        disabled={disabled}
        onChange={() => onChange(option.id)}
      />
      <span><strong>{option.label}</strong>{option.description ? <small>{option.description}</small> : null}</span>
    </label>)}
  </div>;
}

export function SettingsActionRow({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions: ReactNode;
}) {
  return <SettingsRow title={title} description={description}>
    <div className="settings-control-row-actions">{actions}</div>
  </SettingsRow>;
}

export function SettingsStatus({
  tone = "muted",
  children,
}: {
  tone?: SettingsTone;
  children: ReactNode;
}) {
  return <span className={`settings-control-status ${tone}`}>{children}</span>;
}

export function SettingsNotice({
  tone = "muted",
  title,
  children,
}: {
  tone?: SettingsTone;
  title: string;
  children: ReactNode;
}) {
  return <article className={`settings-control-notice ${tone}`}>
    <strong>{title}</strong>
    <p>{children}</p>
  </article>;
}
