// Brand mark, persistent study-context bar and bottom status strip.
import { useEffect, useState } from "react";
import { api } from "../services/api";
import { useQuery } from "../services/query";
import { fmtDate, humanise, shortHash } from "../lib/format";
import { useWorkbench } from "./workbench";
import s from "./shell.module.css";

export function BrandMark() {
  return (
    <a className={s.brand} href="#/overview" aria-label="HaritVahan, go to overview">
      <span className={s.brandRow}>
        <svg className={s.brandCell} width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
          <rect x="1" y="2" width="17" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <rect x="18.5" y="6" width="2.5" height="6" fill="currentColor" />
          <rect x="4" y="5" width="4" height="8" style={{ fill: "var(--dye-ip)" }} />
          <rect x="8" y="5" width="3" height="8" style={{ fill: "var(--dye-ia)" }} />
          <rect x="11" y="5" width="4" height="8" style={{ fill: "var(--dye-gp)" }} />
        </svg>
        <span className={s.brandWord}>HaritVahan</span>
      </span>
      <span className={s.brandDeva} lang="hi">हरित वाहन</span>
      <span className={s.brandTag}>India-adjusted LCA for battery packs and electric powertrains</span>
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
  return (
    <div className={s.ctx} data-testid="context-bar">
      <div className={s.ctxRow}>
        <div className={s.ctxPick}>
          <div className={s.ctxSelect}>
            <label htmlFor="ctx-study">Study</label>
            <select id="ctx-study" value={wb.studyId ?? ""} onChange={(e: { target: HTMLSelectElement }) => wb.selectStudy(e.target.value)} data-testid="ctx-study">
              {studies.length === 0 && <option value="">Loading studies…</option>}
              {studies.map((x) => <option key={x.study_id} value={x.study_id}>{x.title}{x.synthetic ? " (synthetic)" : ""}</option>)}
            </select>
          </div>
          <div className={s.ctxSelect}>
            <label htmlFor="ctx-scenario">Scenario</label>
            <select id="ctx-scenario" value={wb.scenarioId ?? ""} onChange={(e: { target: HTMLSelectElement }) => wb.selectScenario(e.target.value)} data-testid="ctx-scenario">
              {(st?.scenarios ?? []).map((x) => <option key={x.scenario_id} value={x.scenario_id}>{x.name}</option>)}
            </select>
          </div>
        </div>
        <div className={s.ctxTools}>
          <button type="button" className={s.searchBtn} onClick={onSearch} aria-keyshortcuts="Control+K" data-testid="open-search">
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.6" /></svg>
            Search the workbench <span className={s.kbd}>Ctrl K</span>
          </button>
          <button type="button" className={s.iconBtn} onClick={() => wb.setTheme(wb.theme === "paper" ? "night" : "paper")}
            aria-label={wb.theme === "paper" ? "Switch to the dark Night theme" : "Switch to the light Paper theme"} title="Toggle theme" data-testid="theme-toggle">
            {wb.theme === "paper" ? (
              <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 9.5A5.5 5.5 0 0 1 6.5 3a5.5 5.5 0 1 0 6.5 6.5z" fill="currentColor" /></svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor" /><g stroke="currentColor" strokeWidth="1.4">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <line key={a} x1="8" y1="1" x2="8" y2="2.8" transform={`rotate(${a} 8 8)`} />)}</g></svg>
            )}
          </button>
        </div>
      </div>
      <dl className={s.facts} aria-label="Study context">
        <div className={s.fact}><dt>System</dt><dd>{ps ? `${ps.chemistry ? `${ps.chemistry} ` : ""}${humanise(ps.type).toLowerCase()}${st?.synthetic ? " (synthetic)" : ""}` : "—"}</dd></div>
        <div className={s.fact}><dt>Functional unit</dt><dd data-testid="ctx-fu">{ps?.functional_unit.description ?? "—"}</dd></div>
        <div className={s.fact}><dt>Boundary</dt><dd>{ps ? `Cradle-to-gate, ${ps.boundary.included_stages.length} stages` : "—"}</dd></div>
        <div className={s.fact}><dt>Geography</dt><dd>{st ? `${st.geography} (${st.reference_year})` : "—"}</dd></div>
        <div className={s.fact}><dt>Grid factor</dt><dd>{elecIN?.edition_label?.split(" (")[0].replace(" — ", ", ") ?? (r ? "No Indian grid electricity" : "—")}</dd></div>
        <div className={s.fact}><dt>Method</dt><dd title={r ? `Engine ${r.engine.version}` : undefined}>{r ? r.method.id.replace("IPCC-AR6-GWP100", "IPCC AR6 GWP100") : wb.meta.data?.method_id ?? "—"}</dd></div>
        <div className={s.fact}><dt>Version</dt><dd>{st ? `v${st.version_no}, ${humanise(st.status).toLowerCase()}` : "—"}</dd></div>
      </dl>
    </div>
  );
}

export function StatusStrip() {
  const wb = useWorkbench();
  const health = useQuery("health", (s) => api.health(s));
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
