// Brand mark, top bar (study and scenario switchers, search, theme), study-context chips and the status strip.
import { useEffect, useState } from "react";
import { Icon } from "../components";
import { api } from "../services/api";
import { useQuery } from "../services/query";
import { fmtDate, humanise, shortHash } from "../lib/format";
import { useWorkbench } from "./workbench";
import s from "./shell.module.css";

export function BrandMark() {
  return (
    <a className={s.brand} href="#/overview" aria-label="HaritVahan, go to overview">
      <svg className={s.brandCell} width="30" height="24" viewBox="0 0 30 24" aria-hidden="true">
        <rect x="1.5" y="3" width="23" height="18" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <rect x="25.5" y="8.5" width="3" height="7" rx="1" fill="currentColor" />
        <rect x="5.5" y="7" width="4.5" height="10" rx="1" style={{ fill: "var(--dye-ip)" }} />
        <rect x="10.75" y="7" width="4.5" height="10" rx="1" style={{ fill: "var(--dye-ia)" }} />
        <rect x="16" y="7" width="4.5" height="10" rx="1" style={{ fill: "var(--dye-gp)" }} />
      </svg>
      <span className={s.brandText}>
        <span className={s.brandWord}>HaritVahan</span>
        <span className={s.brandDeva} lang="hi">हरित वाहन</span>
      </span>
    </a>
  );
}

export function ContextBar({ onSearch }: { onSearch: () => void }) {
  const wb = useWorkbench();
  const st = wb.study.data;
  const r = wb.calc.data?.result;
  const studies = wb.studies.data?.studies ?? [];
  const elecIN = r?.electricity?.IN;
  const ps = st?.product_system;
  const chips: { label: string; value: string; icon: string; testId?: string; title?: string }[] = [
    { label: "Product system", icon: ps?.type === "BATTERY_PACK" ? "material" : "component",
      value: ps ? `${ps.chemistry ? `${ps.chemistry} ` : ""}${humanise(ps.type).toLowerCase()}${st?.synthetic ? " (synthetic)" : ""}` : "—" },
    { label: "Functional unit", icon: "gate", value: ps?.functional_unit.description ?? "—", testId: "ctx-fu" },
    { label: "Boundary", icon: "network", value: ps ? `Cradle-to-gate, ${ps.boundary.included_stages.length} stages` : "—" },
    { label: "Geography", icon: "hub", value: st ? `${st.geography}, ${st.reference_year}` : "—" },
    { label: "Grid factor", icon: "energy", value: elecIN?.edition_label?.split(" (")[0].replace(" — ", ", ") ?? (r ? "No Indian grid electricity" : "—"),
      title: elecIN?.edition_label ?? undefined },
    { label: "Method and version", icon: "validation",
      value: `${r ? r.method.id.replace("IPCC-AR6-GWP100", "IPCC AR6 GWP100") : wb.meta.data?.method_id ?? "—"}${st ? `, v${st.version_no} ${humanise(st.status).toLowerCase()}` : ""}`,
      title: r ? `Engine ${r.engine.version}` : undefined },
  ];
  return (
    <div className={s.ctx} data-testid="context-bar">
      <div className={s.ctxRow}>
        <div className={s.ctxPick}>
          <label className={s.pick} title="Study">
            <Icon name="studies" className={s.pickIcon} />
            <span className={s.pickLabel}>Study</span>
            <select id="ctx-study" aria-label="Study" value={wb.studyId ?? ""} onChange={(e: { target: HTMLSelectElement }) => wb.selectStudy(e.target.value)} data-testid="ctx-study">
              {studies.length === 0 && <option value="">Loading studies…</option>}
              {studies.map((x) => <option key={x.study_id} value={x.study_id}>{x.title}{x.synthetic ? " (synthetic)" : ""}</option>)}
            </select>
            <Icon name="chevronDown" size={14} className={s.pickChevron} />
          </label>
          <label className={s.pick} title="Scenario">
            <Icon name="scenarios" className={s.pickIcon} />
            <span className={s.pickLabel}>Scenario</span>
            <select id="ctx-scenario" aria-label="Scenario" value={wb.scenarioId ?? ""} onChange={(e: { target: HTMLSelectElement }) => wb.selectScenario(e.target.value)} data-testid="ctx-scenario">
              {(st?.scenarios ?? []).map((x) => <option key={x.scenario_id} value={x.scenario_id}>{x.name}</option>)}
            </select>
            <Icon name="chevronDown" size={14} className={s.pickChevron} />
          </label>
        </div>
        <div className={s.ctxTools}>
          <button type="button" className={s.searchBtn} onClick={onSearch} aria-keyshortcuts="Control+K" data-testid="open-search">
            <Icon name="search" size={15} />
            <span className={s.searchText}>Search</span> <span className={s.kbd}>Ctrl K</span>
          </button>
          <button type="button" className={s.iconBtn} onClick={() => wb.setTheme(wb.theme === "paper" ? "night" : "paper")}
            aria-label={wb.theme === "paper" ? "Switch to the dark Night theme" : "Switch to the light Paper theme"} title="Toggle theme" data-testid="theme-toggle">
            <Icon name={wb.theme === "paper" ? "moon" : "sun"} size={15} />
          </button>
        </div>
      </div>
      <dl className={s.chips} aria-label="Study context">
        {chips.map((c) => (
          <div key={c.label} className={s.chip} title={c.title ? `${c.label}: ${c.title}` : c.label}>
            <dt className="sr-only">{c.label}</dt>
            <Icon name={c.icon} size={13} className={s.chipIcon} />
            <dd data-testid={c.testId}>{c.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function StatusStrip() {
  const wb = useWorkbench();
  const health = useQuery("health", (sig) => api.health(sig));
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 30000);
    return () => window.clearInterval(t);
  }, []);
  const calc = wb.calc.data;
  const apiOk = !!health.data && !health.error;
  return (
    <div className={s.status} data-testid="status-strip">
      <span className={s.statusItem}>
        <span className={`${s.dot} ${health.error ? s.dotBad : apiOk ? "" : s.dotPending}`} aria-hidden="true" />
        {health.error ? "API unreachable" : apiOk ? "API connected" : "Connecting"}
      </span>
      <span className={s.statusItem}><b>Run</b> <code>{calc?.run_id ?? (wb.calc.loading ? "calculating…" : "—")}</code></span>
      <span className={s.statusItem} title={calc?.input_hash}><b>Input hash</b> <code>{shortHash(calc?.input_hash, 12)}</code></span>
      <span className={s.statusItem}><b>Engine</b> {wb.meta.data?.engine_version ?? "—"}</span>
      <span className={s.statusItem}><b>Data register</b> v{wb.meta.data?.source_register.register_version ?? "—"}</span>
      {wb.readOnly && <span className={s.statusItem}><b>Mode</b> read-only demo</span>}
      {wb.activeFilterCount > 0 && <span className={`${s.statusItem} ${s.statusFilter}`} data-testid="filters-active">{wb.activeFilterCount} shared filter{wb.activeFilterCount > 1 ? "s" : ""} active</span>}
      <span className={`${s.statusItem} ${s.statusRight}`}>{calc ? `Calculated ${fmtDate(calc.created_at)}` : "No calculation yet"}</span>
    </div>
  );
}
