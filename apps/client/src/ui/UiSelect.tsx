import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./UiSelect.css";

export interface UiSelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
  group?: string;
}

export interface UiSelectProps {
  id?: string;
  value: string;
  options: UiSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  menuClassName?: string;
  disabled?: boolean;
  placeholder?: ReactNode;
  variant?: "default" | "compact";
}

export function UiSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  className,
  menuClassName,
  disabled = false,
  placeholder = "请选择",
  variant = "default",
}: UiSelectProps) {
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: "above" | "below";
  }>();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const selectedOption = options.find((option) => option.value === value);
  const enabledOptions = options.filter((option) => !option.disabled);

  useEffect(() => {
    if (!open) return;

    function closeOnPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    }

    document.addEventListener("pointerdown", closeOnPointerDown);
    return () => document.removeEventListener("pointerdown", closeOnPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) {
      setMenuPosition(undefined);
      return;
    }

    function updateMenuPosition() {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const gap = 7;
      const viewportPadding = 12;
      const preferredHeight = Math.min(Math.max(options.length * 40 + 12, 96), 300);
      const belowSpace = window.innerHeight - rect.bottom - gap - viewportPadding;
      const aboveSpace = rect.top - gap - viewportPadding;
      const placement = belowSpace >= Math.min(preferredHeight, 180) || belowSpace >= aboveSpace ? "below" : "above";
      const availableSpace = Math.max(96, placement === "below" ? belowSpace : aboveSpace);
      setMenuPosition({
        top: placement === "below" ? rect.bottom + gap : rect.top - gap,
        left: Math.min(Math.max(viewportPadding, rect.left), Math.max(viewportPadding, window.innerWidth - rect.width - viewportPadding)),
        width: rect.width,
        maxHeight: Math.min(preferredHeight, availableSpace),
        placement,
      });
    }

    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [open, options.length]);

  function selectValue(nextValue: string) {
    onChange(nextValue);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveSelection(direction: 1 | -1) {
    if (!enabledOptions.length) return;
    const currentIndex = enabledOptions.findIndex((option) => option.value === value);
    const nextIndex = currentIndex < 0
      ? direction > 0 ? 0 : enabledOptions.length - 1
      : (currentIndex + direction + enabledOptions.length) % enabledOptions.length;
    onChange(enabledOptions[nextIndex].value);
  }

  function selectEdge(edge: "first" | "last") {
    const nextOption = edge === "first" ? enabledOptions[0] : enabledOptions[enabledOptions.length - 1];
    if (nextOption) onChange(nextOption.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setOpen((current) => !current);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      moveSelection(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setOpen(true);
      selectEdge(event.key === "Home" ? "first" : "last");
    }
  }

  const rootClasses = [
    "ui-select-popover",
    variant === "compact" ? "ui-select-popover--compact" : "",
    className,
  ].filter(Boolean).join(" ");
  // 若下拉位于原生 showModal() 顶层 <dialog> 内，将弹层挂载到该 dialog 内避免被 top-layer 遮挡。
  const portalTarget = rootRef.current?.closest("dialog[open]") ?? document.body;

  return <div
    ref={rootRef}
    className={rootClasses}
    onBlur={(event) => {
      const nextTarget = event.relatedTarget as Node | null;
      if (!rootRef.current?.contains(nextTarget) && !menuRef.current?.contains(nextTarget)) setOpen(false);
    }}
  >
    <button
      ref={triggerRef}
      id={id}
      type="button"
      className={`ui-select-popover__trigger${open ? " is-open" : ""}`}
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listboxId}
      disabled={disabled}
      onClick={() => setOpen((current) => !current)}
      onKeyDown={handleKeyDown}
    >
      <span className="ui-select-popover__value">{selectedOption?.label ?? placeholder}</span>
      <span className="ui-select-popover__chevron" aria-hidden="true"/>
    </button>

    {open && menuPosition && createPortal(<div
      ref={menuRef}
      id={listboxId}
      className={`ui-select-popover__menu is-${menuPosition.placement}${variant === "compact" ? " ui-select-popover__menu--compact" : ""}${menuClassName ? ` ${menuClassName}` : ""}`}
      role="listbox"
      aria-label={ariaLabel}
      style={{
        top: menuPosition.placement === "below" ? menuPosition.top : undefined,
        bottom: menuPosition.placement === "above" ? window.innerHeight - menuPosition.top : undefined,
        left: menuPosition.left,
        width: menuPosition.width,
        maxHeight: menuPosition.maxHeight,
      }}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        const showGroup = Boolean(option.group && options[index - 1]?.group !== option.group);
        return <Fragment key={option.value}>
          {showGroup && <div className="ui-select-popover__group" role="presentation">{option.group}</div>}
          <div
            className={`ui-select-popover__option${selected ? " is-selected" : ""}`}
            role="option"
            aria-selected={selected}
            aria-disabled={option.disabled || undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (!option.disabled) selectValue(option.value);
            }}
          >
            <span className="ui-select-popover__option-content">{option.label}</span>
            <span className="ui-select-popover__option-mark" aria-hidden="true">{selected ? "✓" : ""}</span>
          </div>
        </Fragment>;
      })}
    </div>, portalTarget)}
  </div>;
}
