// Domain-neutral form and navigation controls.
import { useId, useRef } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import s from "./controls.module.css";

export interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "quiet" | "danger";
  size?: "md" | "sm";
  type?: "button" | "submit";
  disabled?: boolean;
  pending?: boolean;
  title?: string;
  ariaLabel?: string;
  href?: string;
  download?: string | boolean;
  testId?: string;
  ariaExpanded?: boolean;
  ariaPressed?: boolean;
}

/** Button or link styled as a button. `pending` shows a spinner and disables the control. */
export function Button({ children, onClick, variant = "primary", size = "md", type = "button", disabled, pending, title, ariaLabel, href, download, testId, ariaExpanded, ariaPressed }: ButtonProps) {
  const cls = [s.button, variant !== "primary" ? s[variant] : "", size === "sm" ? s.sm : ""].join(" ");
  if (href && !disabled) {
    return (
      <a className={cls} href={href} download={download === true ? "" : download || undefined} title={title} aria-label={ariaLabel} data-testid={testId}>
        {children}
      </a>
    );
  }
  return (
    <button className={cls} type={type} onClick={onClick} disabled={disabled || pending} title={title} aria-label={ariaLabel}
      aria-busy={pending || undefined} data-testid={testId} aria-expanded={ariaExpanded} aria-pressed={ariaPressed}>
      {pending && <span className={s.spinner} aria-hidden="true" />}
      {children}
    </button>
  );
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

/** Label + control + hint/error wiring. The child render-prop receives the control id and aria-describedby. */
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={s.field}>
      <label className={s.fieldLabel} htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {hint && <span id={hintId} className={s.fieldHint}>{hint}</span>}
      {error && <span id={errId} className={s.fieldError} role="alert">{error}</span>}
    </div>
  );
}

export interface Option { value: string; label: string; disabled?: boolean }

export function Select({ id, value, onChange, options, placeholder, describedBy, invalid, ariaLabel, testId, disabled }: {
  id?: string; value: string; onChange: (v: string) => void; options: Option[]; placeholder?: string; describedBy?: string;
  invalid?: boolean; ariaLabel?: string; testId?: string; disabled?: boolean;
}) {
  return (
    <select id={id} className={`${s.select} ${invalid ? s.invalid : ""}`} value={value} aria-label={ariaLabel} aria-describedby={describedBy}
      aria-invalid={invalid || undefined} data-testid={testId} disabled={disabled} onChange={(e: { target: HTMLSelectElement }) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>)}
    </select>
  );
}

export function TextInput({ id, value, onChange, placeholder, describedBy, invalid, type = "text", ariaLabel, testId, step, min, max, disabled, onKeyDown }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; describedBy?: string; invalid?: boolean;
  type?: "text" | "number" | "search"; ariaLabel?: string; testId?: string; step?: string; min?: string; max?: string; disabled?: boolean;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <input id={id} className={`${s.input} ${invalid ? s.invalid : ""}`} type={type} value={value} placeholder={placeholder} aria-label={ariaLabel}
      aria-describedby={describedBy} aria-invalid={invalid || undefined} data-testid={testId} step={step} min={min} max={max} disabled={disabled}
      onKeyDown={onKeyDown} onChange={(e: { target: HTMLInputElement }) => onChange(e.target.value)} />
  );
}

export function TextArea({ id, value, onChange, placeholder, describedBy, rows = 3, testId }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; describedBy?: string; rows?: number; testId?: string;
}) {
  return <textarea id={id} className={s.textarea} value={value} rows={rows} placeholder={placeholder} aria-describedby={describedBy} data-testid={testId}
    onChange={(e: { target: HTMLTextAreaElement }) => onChange(e.target.value)} />;
}

export function Toggle({ checked, onChange, label, testId, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; testId?: string; disabled?: boolean }) {
  return (
    <label className={s.toggle}>
      <input type="checkbox" checked={checked} disabled={disabled} data-testid={testId} onChange={(e: { target: HTMLInputElement }) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export interface TabDef { key: string; label: ReactNode; count?: number }

/** Accessible tab list (roving focus with arrow keys). Render the active panel yourself with role="tabpanel". */
export function Tabs({ tabs, active, onChange, label, idPrefix }: { tabs: TabDef[]; active: string; onChange: (k: string) => void; label: string; idPrefix: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.key === active);
    const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    onChange(tabs[next].key);
    const btn = ref.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next];
    btn?.focus();
  };
  return (
    <div className={s.tabs} role="tablist" aria-label={label} ref={ref} onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.key} id={`${idPrefix}-tab-${t.key}`} role="tab" type="button" className={s.tab} aria-selected={t.key === active}
          aria-controls={`${idPrefix}-panel-${t.key}`} tabIndex={t.key === active ? 0 : -1} onClick={() => onChange(t.key)}>
          {t.label}
          {t.count !== undefined && <span className={s.tabCount}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange, label }: { options: Option[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className={s.segmented} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Two-column definition list for metadata. Items with null/undefined values show an explanation instead of a blank. */
export function KeyValue({ items, compact, testId }: { items: [ReactNode, ReactNode][]; compact?: boolean; testId?: string }) {
  return (
    <dl className={`${s.kv} ${compact ? s.kvCompact : ""}`} data-testid={testId}>
      {items.map(([k, v], i) => (
        <div key={i} style={{ display: "contents" }}>
          <dt>{k}</dt>
          <dd>{v === null || v === undefined || v === "" ? <span className="muted">Not recorded</span> : v}</dd>
        </div>
      ))}
    </dl>
  );
}
