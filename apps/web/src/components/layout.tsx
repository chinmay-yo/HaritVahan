// PageHeader, Panel and KpiTile — structural primitives.
import type { ReactNode } from "react";
import s from "./layout.module.css";

/** Page title block. `actions` sit to the right; `children` render under the description. */
export function PageHeader({ title, description, actions, children }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className={s.header}>
      <div className={s.headerText}>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
      {actions && <div className={s.headerActions}>{actions}</div>}
    </header>
  );
}

export interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  /** Remove body padding (for tables that run edge to edge). */
  flush?: boolean;
  sunk?: boolean;
  id?: string;
  testId?: string;
  className?: string;
  as?: "section" | "aside" | "div";
}

/** A report sheet: hairline border, optional head and foot. Region is labelled by its title. */
export function Panel({ title, subtitle, actions, footer, children, flush, sunk, id, testId, className, as = "section" }: PanelProps) {
  const Tag = as as "section";
  const headingId = id ? `${id}-title` : undefined;
  return (
    <Tag className={`${s.panel} ${sunk ? s.sunk : ""} ${className ?? ""}`} id={id} data-testid={testId} aria-labelledby={title ? headingId : undefined}>
      {(title || actions) && (
        <div className={s.panelHead}>
          {title && (
            <h2 className={s.panelTitle} id={headingId}>
              {title}
              {subtitle && <span className={s.panelSub}>{subtitle}</span>}
            </h2>
          )}
          {actions && <div className={s.panelActions}>{actions}</div>}
        </div>
      )}
      <div className={`${s.panelBody} ${flush ? s.flush : ""}`}>{children}</div>
      {footer && <div className={s.panelFoot}>{footer}</div>}
    </Tag>
  );
}

export interface KpiTileProps {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  detail?: ReactNode;
  status?: "pass" | "warn" | "fail";
  /** When set, the tile becomes a button that opens the calculation/evidence behind the number. */
  onDrill?: () => void;
  drillLabel?: string;
  testId?: string;
}

/** A single reading with unit and context. Drillable tiles say so and are keyboard operable. */
export function KpiTile({ label, value, unit, detail, status, onDrill, drillLabel = "Details", testId }: KpiTileProps) {
  const cls = `${s.kpi} ${status === "pass" ? s.kpiPass : status === "warn" ? s.kpiWarn : status === "fail" ? s.kpiFail : ""}`;
  const body = (
    <>
      <span className={s.kpiLabel}>{label}</span>
      <span className={s.kpiValue}>
        <span className={s.kpiNumber}>{value}</span>
        {unit && <span className={s.kpiUnit}>{unit}</span>}
      </span>
      {detail && <span className={s.kpiDetail}>{detail}</span>}
    </>
  );
  if (onDrill) {
    return (
      <button type="button" className={cls} onClick={onDrill} data-testid={testId}>
        {body}
        <span className={s.kpiDrill} aria-hidden="true">{drillLabel}</span>
      </button>
    );
  }
  return <div className={cls} data-testid={testId}>{body}</div>;
}
