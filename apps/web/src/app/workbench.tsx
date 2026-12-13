// Global workbench state: study context, shared filters, drill-down target, theme. Owned by the shell (agents.md §7.3).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../services/api";
import { invalidate, useQuery } from "../services/query";
import type { QueryState } from "../services/query";
import type { Meta, MonteCarloResult, RunEnvelope, RunSummary, StudyDetail, StudySummary, ValidationReport, DeterministicResult } from "../services/types";
import { navigate, setQuery, useRoute } from "./router";
import type { PageKey, Route } from "./router";

export interface Filters {
  q: string;
  stage: string;
  prov: string;
  status: string;
  scope: string;
}

export type DrillKind = "exchange" | "source" | "stage" | "prov" | "material" | "group" | "total" | "uncertainty" | "electricity" | "check" | "driver";
export interface DrillTarget { kind: DrillKind; id: string }

export type Theme = "paper" | "night";

export interface MonteCarloState {
  summary: RunSummary | undefined;
  run: RunEnvelope<MonteCarloResult> | undefined;
  loading: boolean;
  error: Error | undefined;
  /** True when the run used different inputs from the current deterministic result. */
  stale: boolean;
}

export interface Workbench {
  route: Route;
  meta: QueryState<Meta>;
  studies: QueryState<{ studies: StudySummary[] }>;
  studyId: string | null;
  study: QueryState<StudyDetail>;
  scenarioId: string | null;
  versionId: string | null;
  calc: QueryState<RunEnvelope<DeterministicResult>>;
  runs: QueryState<{ runs: RunSummary[] }>;
  mc: MonteCarloState;
  validation: QueryState<ValidationReport>;
  filters: Filters;
  activeFilterCount: number;
  setFilters: (patch: Partial<Filters>) => void;
  clearFilters: () => void;
  selectStudy: (id: string, page?: PageKey) => void;
  selectScenario: (id: string) => void;
  drill: DrillTarget | null;
  openDrill: (t: DrillTarget) => void;
  closeDrill: () => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  readOnly: boolean;
  refreshStudy: (studyId?: string) => void;
}

const Ctx = createContext<Workbench | null>(null);

function readStored(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeStored(key: string, value: string): void {
  try { window.localStorage.setItem(key, value); } catch { /* storage unavailable — keep in memory only */ }
}

export function parseDrill(raw: string | undefined): DrillTarget | null {
  if (!raw) return null;
  const i = raw.indexOf(":");
  if (i < 1) return null;
  return { kind: raw.slice(0, i) as DrillKind, id: raw.slice(i + 1) };
}

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const route = useRoute();
  const [theme, setThemeState] = useState<Theme>(() => (readStored("hv-theme") === "night" ? "night" : "paper"));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const meta = useQuery("meta", (s) => api.meta(s));
  const studies = useQuery("studies", (s) => api.studies(false, s));

  const list = studies.data?.studies ?? [];
  const requested = route.query.study || readStored("hv-study") || "";
  const studyId = list.length
    ? (list.find((s) => s.study_id === requested)?.study_id ?? list.find((s) => !s.synthetic)?.study_id ?? list[0].study_id)
    : requested || null;

  const study = useQuery(studyId ? `study:${studyId}` : null, (s) => api.study(studyId as string, s));
  const versionId = study.data?.current_version_id ?? null;
  const scenarioIds = study.data?.scenarios.map((s) => s.scenario_id) ?? [];
  const scenarioId = study.data
    ? (scenarioIds.includes(route.query.scenario ?? "") ? route.query.scenario : study.data.baseline_scenario_id)
    : null;

  useEffect(() => {
    if (studyId) writeStored("hv-study", studyId);
  }, [studyId]);

  const ctxKey = studyId && versionId && scenarioId ? `${studyId}:${versionId}:${scenarioId}` : null;
  const calc = useQuery(ctxKey ? `calc:${ctxKey}` : null, () => api.calculate(studyId as string, scenarioId as string, versionId as string));
  const validation = useQuery(ctxKey ? `validation:${ctxKey}` : null, (s) => api.validation(studyId as string, scenarioId as string, versionId as string, s));
  const runs = useQuery(studyId ? `runs:${studyId}` : null, (s) => api.runs(studyId as string, {}, s));

  const mcSummary = useMemo(() => {
    const rs = runs.data?.runs ?? [];
    return rs.find((r) => r.kind === "MONTE_CARLO" && r.scenario_id === scenarioId && r.version_id === versionId);
  }, [runs.data, scenarioId, versionId]);
  const mcRun = useQuery(mcSummary ? `run:${mcSummary.run_id}` : null, (s) => api.run<MonteCarloResult>(mcSummary!.run_id, s));
  const mc: MonteCarloState = {
    summary: mcSummary,
    run: mcRun.data,
    loading: runs.loading || mcRun.loading,
    error: runs.error ?? mcRun.error,
    stale: !!(mcRun.data && calc.data && mcRun.data.input_hash !== calc.data.input_hash),
  };

  const filters: Filters = {
    q: route.query.q ?? "",
    stage: route.query.stage ?? "",
    prov: route.query.prov ?? "",
    status: route.query.status ?? "",
    scope: route.query.scope ?? "",
  };
  const activeFilterCount = Object.values(filters).filter(Boolean).length;

  const setFilters = useCallback((patch: Partial<Filters>) => {
    const p: Record<string, string | null> = {};
    for (const [k, v] of Object.entries(patch)) p[k] = v ? String(v) : null;
    setQuery(p);
  }, []);
  const clearFilters = useCallback(() => setQuery({ q: null, stage: null, prov: null, status: null, scope: null }), []);

  const selectStudy = useCallback((id: string, page?: PageKey) => {
    writeStored("hv-study", id);
    if (page) navigate(page, { study: id, scenario: null, drill: null });
    else setQuery({ study: id, scenario: null, drill: null }, { replace: false });
  }, []);
  const selectScenario = useCallback((id: string) => setQuery({ scenario: id }, { replace: false }), []);

  const drill = parseDrill(route.query.drill);
  const openDrill = useCallback((t: DrillTarget) => setQuery({ drill: `${t.kind}:${t.id}` }, { replace: false }), []);
  const closeDrill = useCallback(() => setQuery({ drill: null }, { replace: false }), []);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    writeStored("hv-theme", t);
  }, []);

  const refreshStudy = useCallback((sid?: string) => {
    const id = sid ?? studyId;
    invalidate("studies", ...(id ? [`study:${id}`, `runs:${id}`, `annotations:${id}`, `audit:${id}`, `ingestions:${id}`] : []));
  }, [studyId]);

  const value: Workbench = {
    route, meta, studies, studyId, study, scenarioId: scenarioId ?? null, versionId, calc, runs, mc, validation,
    filters, activeFilterCount, setFilters, clearFilters, selectStudy, selectScenario, drill, openDrill, closeDrill,
    theme, setTheme, readOnly: !!meta.data?.read_only, refreshStudy,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkbench(): Workbench {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWorkbench must be used inside <WorkbenchProvider>");
  return v;
}
