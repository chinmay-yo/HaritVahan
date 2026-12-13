// FilterBar and ChartFrame.
import { useState } from "react";
import type { ReactNode } from "react";
import { Button, Segmented, Select, TextInput } from "./controls";
import type { Option } from "./controls";
import { DataTable } from "./DataTable";
import type { Column } from "./DataTable";
import s from "./frame.module.css";

export interface FilterDef { key: string; label: string; value: string; options: Option[]; allLabel?: string }

/**
 * Filter controls bound to one shared source of truth (the caller owns the state).
 * Active filters are repeated as removable chips so the filtered state is never hidden.
 */
export function FilterBar({ filters, onChange, search, onClear, note, testId }: {
  filters: FilterDef[];
  onChange: (key: string, value: string) => void;
  search?: { value: string; placeholder?: string; label?: string };
  onClear?: () => void;
  note?: ReactNode;
  testId?: string;
}) {
  const active = filters.filter((f) => f.value);
  const hasActive = active.length > 0 || !!search?.value;
  return (
    <div className={s.filterBar} role="search" data-testid={testId ?? "filter-bar"}>
      {search && (
        <div className={`${s.filterItem} ${s.filterSearch}`}>
          <label htmlFor="hv-filter-q">{search.label ?? "Search"}</label>
          <TextInput id="hv-filter-q" type="search" value={search.value} placeholder={search.placeholder} onChange={(v) => onChange("q", v)} />
        </div>
      )}
      {filters.map((f) => (
        <div className={s.filterItem} key={f.key}>
          <label htmlFor={`hv-filter-${f.key}`}>{f.label}</label>
          <Select id={`hv-filter-${f.key}`} value={f.value} onChange={(v) => onChange(f.key, v)} options={f.options} placeholder={f.allLabel ?? "All"} testId={`filter-${f.key}`} />
        </div>
      ))}
      <div className={s.filterMeta}>
        {note}
        {onClear && <Button variant="quiet" size="sm" onClick={onClear} disabled={!hasActive}>Clear filters</Button>}
      </div>
      {hasActive && (
        <div className={s.chips} aria-label="Active filters">
          {search?.value && (
            <span className={s.chip}>Search: “{search.value}” <button type="button" aria-label="Remove search filter" onClick={() => onChange("q", "")}>×</button></span>
          )}
          {active.map((f) => (
            <span className={s.chip} key={f.key}>
              {f.label}: {f.options.find((o) => o.value === f.value)?.label ?? f.value}
              <button type="button" aria-label={`Remove ${f.label} filter`} onClick={() => onChange(f.key, "")}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export interface ChartContext {
  unit: string;
  scenario?: string;
  boundary?: string;
  method?: string;
}

export interface ChartFrameProps<T> {
  title: ReactNode;
  context: ChartContext;
  /** Plain statement of what the values are: measured, adapted, proxy or modelled. */
  basis?: ReactNode;
  /** Exact-value table equivalent of the chart (required for result charts). */
  table?: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; exportName?: string };
  actions?: ReactNode;
  children: ReactNode;
  /** Text alternative describing the chart's main finding. */
  description: string;
  testId?: string;
}

/** Chart wrapper: title, units/scenario/boundary/method line, data-basis note, and a Chart/Table switch. */
export function ChartFrame<T>({ title, context, basis, table, actions, children, description, testId }: ChartFrameProps<T>) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <div className={s.frame} data-testid={testId}>
      <div className={s.frameHead}>
        <div>
          <div className={s.frameTitle}>{title}</div>
          <div className={s.frameContext}>
            <span><b>Unit</b> {context.unit}</span>
            {context.scenario && <span><b>Scenario</b> {context.scenario}</span>}
            {context.boundary && <span><b>Boundary</b> {context.boundary}</span>}
            {context.method && <span><b>Method</b> {context.method}</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {actions}
          {table && (
            <Segmented label="Chart or table view" value={view} onChange={(v) => setView(v as "chart" | "table")}
              options={[{ value: "chart", label: "Chart" }, { value: "table", label: "Table" }]} />
          )}
        </div>
      </div>
      {basis && <div className={s.frameBasis}>{basis}</div>}
      {view === "chart" || !table ? (
        <figure className={s.figure} aria-label={description}>
          {children}
          <figcaption className="sr-only">{description}</figcaption>
        </figure>
      ) : (
        <DataTable columns={table.columns} rows={table.rows} rowKey={table.rowKey} caption={description} pageSize={0} onRowClick={table.onRowClick}
          exportName={table.exportName} dense />
      )}
    </div>
  );
}
