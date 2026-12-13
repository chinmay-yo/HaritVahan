// Dense, accessible data table: search, sort, pagination, units in headers, null explanations, CSV export, row drill-down.
import { useEffect, useMemo, useState } from "react";
import type { ReactNode, KeyboardEvent } from "react";
import { Button } from "./controls";
import { Skeleton } from "./states";
import { csvTable } from "../lib/csv";
import s from "./DataTable.module.css";

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Unit shown under the header, e.g. "kgCO2e per FU". */
  unit?: string;
  align?: "left" | "right" | "center";
  width?: string;
  /** Plain value used for sorting, searching and CSV export. Defaults to row[key]. */
  value?: (row: T) => string | number | null | undefined;
  render?: (row: T) => ReactNode;
  sortable?: boolean;
  /** Why a cell may be empty (shown as a tooltip on the dash). */
  nullHint?: string;
  /** Header text for CSV export when `header` is not a string. */
  csvHeader?: string;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  caption: string;
  showCaption?: boolean;
  search?: boolean;
  searchPlaceholder?: string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  pageSize?: number;
  onRowClick?: (row: T) => void;
  selectedKey?: string | null;
  exportName?: string;
  empty?: ReactNode;
  loading?: boolean;
  toolbar?: ReactNode;
  dense?: boolean;
  testId?: string;
  rowLabel?: (row: T) => string;
}

export function toCsv<T>(columns: Column<T>[], rows: T[]): string {
  return csvTable(columns.map((c) => (c.csvHeader ?? (typeof c.header === "string" ? c.header : c.key)) + (c.unit ? ` (${c.unit})` : "")), rows.map((r) => columns.map((c) => raw(c, r))));
}

function raw<T>(c: Column<T>, row: T): string | number | null | undefined {
  if (c.value) return c.value(row);
  const v = (row as Record<string, unknown>)[c.key];
  if (v === null || v === undefined) return v as null | undefined;
  if (typeof v === "number" || typeof v === "string") return v;
  if (Array.isArray(v)) return v.join("; ");
  return String(v);
}

function download(name: string, text: string) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name.endsWith(".csv") ? name : `${name}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataTable<T>(props: DataTableProps<T>) {
  const { columns, rows, rowKey, caption, showCaption, search, searchPlaceholder, initialSort, pageSize = 25, onRowClick, selectedKey,
    exportName, empty, loading, toolbar, dense, testId, rowLabel } = props;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const all = rows ?? [];
    if (!q.trim()) return all;
    const needle = q.trim().toLowerCase();
    return all.filter((r) => columns.some((c) => String(raw(c, r) ?? "").toLowerCase().includes(needle)));
  }, [rows, q, columns]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return filtered;
    const out = [...filtered];
    out.sort((a, b) => {
      const va = raw(col, a);
      const vb = raw(col, b);
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "en", { numeric: true });
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return out;
  }, [filtered, sort, columns]);

  const pages = pageSize > 0 ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  useEffect(() => {
    if (page > pages) setPage(1);
  }, [page, pages]);
  const visible = pageSize > 0 ? sorted.slice((page - 1) * pageSize, page * pageSize) : sorted;

  const toggleSort = (key: string) => {
    setSort((cur) => (!cur || cur.key !== key ? { key, dir: "desc" } : cur.dir === "desc" ? { key, dir: "asc" } : null));
    setPage(1);
  };

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, row: T) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onRowClick?.(row);
    }
  };

  return (
    <div className={s.wrap} data-testid={testId}>
      {(search || toolbar || exportName) && (
        <div className={s.toolbar}>
          <div className={s.toolbarLeft}>
            {search && (
              <input className={s.search} type="search" value={q} placeholder={searchPlaceholder ?? "Search this table"} aria-label={`Search ${caption}`}
                onChange={(e: { target: HTMLInputElement }) => { setQ(e.target.value); setPage(1); }} />
            )}
            {toolbar}
            <span className={s.count} aria-live="polite">{rows ? `${sorted.length} of ${rows.length} rows` : ""}</span>
          </div>
          {exportName && rows && (
            <Button variant="secondary" size="sm" onClick={() => download(exportName, toCsv(columns, sorted))} title="Download the rows shown (after search and sort) as CSV">
              Download CSV
            </Button>
          )}
        </div>
      )}
      <div className={s.scroller}>
        <table className={`${s.table} ${dense ? s.dense : ""}`}>
          <caption className={showCaption ? undefined : "sr-only"}>{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => {
                const sortable = c.sortable !== false;
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} scope="col" className={c.align === "right" ? s.right : c.align === "center" ? s.center : undefined} style={c.width ? { width: c.width } : undefined}
                    aria-sort={active ? (sort!.dir === "asc" ? "ascending" : "descending") : sortable ? "none" : undefined}>
                    {sortable ? (
                      <button type="button" className={s.sortBtn} onClick={() => toggleSort(c.key)}>
                        <span>{c.header}</span>
                        <span className={s.sortIcon} aria-hidden="true">{active ? (sort!.dir === "asc" ? "▲" : "▼") : "↕"}</span>
                      </button>
                    ) : c.header}
                    {c.unit && <span className={s.unit}>{c.unit}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading && !rows && (
              <tr className={s.emptyRow}><td colSpan={columns.length}><Skeleton lines={5} label={`Loading ${caption}`} /></td></tr>
            )}
            {rows && visible.length === 0 && (
              <tr className={s.emptyRow}><td colSpan={columns.length}>{empty ?? <span className="muted">No rows match. Clear the search or filters to see all rows.</span>}</td></tr>
            )}
            {visible.map((r) => {
              const k = rowKey(r);
              const selected = selectedKey === k;
              return (
                <tr key={k} className={`${onRowClick ? s.clickable : ""} ${selected ? s.selected : ""}`} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  onKeyDown={onRowClick ? (e: KeyboardEvent<HTMLTableRowElement>) => onRowKey(e, r) : undefined} tabIndex={onRowClick ? 0 : undefined}
                  aria-selected={onRowClick ? selected : undefined} aria-label={onRowClick && rowLabel ? rowLabel(r) : undefined} data-row={k}>
                  {columns.map((c) => {
                    const v = raw(c, r);
                    const content = c.render ? c.render(r) : v;
                    const isNull = content === null || content === undefined || content === "";
                    return (
                      <td key={c.key} className={c.align === "right" ? s.right : c.align === "center" ? s.center : undefined}>
                        {isNull ? <span className={s.null} title={c.nullHint ?? "No value recorded"}>—</span> : content}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageSize > 0 && rows && sorted.length > pageSize && (
        <div className={s.pager}>
          <span>Page {page} of {pages}</span>
          <div className={s.pagerBtns}>
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
