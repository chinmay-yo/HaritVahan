// Typed API client — the only module that talks HTTP (agents.md §4.3: UI → typed API client → API).
import type {
  Annotation, AuditEvent, Benchmark, Comparison, DeterministicResult, ElectricityReference, ExchangeDetail, FactorRecord, ImportSchema,
  IngestionRecord, IngestionResponse, InventoryResponse, Job, Meta, MonteCarloResult, NarrativeResponse, PedigreeReference,
  ProvenanceClassDef, ReproduceResult, ResolvedScenario, RunEnvelope, RunSummary, ScenarioTemplate, ScenariosResponse, SearchResult,
  SourceRecord, SpreadResponse, StudyDetail, StudySummary, SupplyChainResponse, InventoryValidation, ValidationReport, VersionDiff,
  GridScenario, VehicleCatalog, VehicleComparison, VehicleDetail, VehicleNetwork,
  VehicleAdded, VehicleCard, VehicleCardCheck, VehicleCardExport, VehicleCardTemplate,
} from "./types";

export const API_BASE = "/api/v1";

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let authToken: string | null = null;
export function setAuthToken(token: string | null): void {
  authToken = token && token.trim() ? token.trim() : null;
}

type Query = Record<string, string | number | boolean | null | undefined>;

export function buildUrl(path: string, query?: Query): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return `${API_BASE}${path}${s ? `?${s}` : ""}`;
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; form?: FormData; signal?: AbortSignal } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), { method, headers, body, signal: opts.signal });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", "The workbench API did not respond. Check that the server is running, then retry.");
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? `Request failed with status ${res.status}`, e?.details);
  }
  return data as T;
}

const get = <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>("GET", path, { query, signal });
const post = <T>(path: string, body?: unknown) => request<T>("POST", path, { body: body ?? {} });
const patch = <T>(path: string, body: unknown) => request<T>("PATCH", path, { body });

export const api = {
  health: (s?: AbortSignal) => get<{ status: string; [k: string]: unknown }>("/health", undefined, s),
  meta: (s?: AbortSignal) => get<Meta>("/meta", undefined, s),
  search: (q: string, s?: AbortSignal) => get<{ query: string; results: SearchResult[] }>("/search", { q }, s),

  sources: (s?: AbortSignal) => get<{ sources: SourceRecord[] }>("/reference/sources", undefined, s),
  source: (id: string, s?: AbortSignal) => get<SourceRecord>(`/reference/sources/${encodeURIComponent(id)}`, undefined, s),
  addSource: (body: Partial<SourceRecord>) => post<SourceRecord>("/reference/sources", body),
  factors: (s?: AbortSignal) => get<{ factors: FactorRecord[] }>("/reference/factors", undefined, s),
  electricity: (s?: AbortSignal) => get<ElectricityReference>("/reference/electricity", undefined, s),
  benchmarks: (s?: AbortSignal) => get<{ benchmarks: Benchmark[] }>("/reference/benchmarks", undefined, s),
  templates: (s?: AbortSignal) => get<{ templates: ScenarioTemplate[] }>("/reference/templates", undefined, s),
  pedigree: (s?: AbortSignal) => get<PedigreeReference>("/reference/pedigree", undefined, s),
  provenanceClasses: (s?: AbortSignal) => get<{ classes: ProvenanceClassDef[] }>("/reference/provenance-classes", undefined, s),
  importSchema: (s?: AbortSignal) => get<ImportSchema>("/reference/import-schema", undefined, s),

  studies: (includeArchived = false, s?: AbortSignal) => get<{ studies: StudySummary[] }>("/studies", { include_archived: includeArchived ? "true" : undefined }, s),
  study: (id: string, s?: AbortSignal) => get<StudyDetail>(`/studies/${id}`, undefined, s),
  createStudy: (body: { title: string; description?: string; base_product_system_id: string; template_ids?: string[]; geography?: string; reference_year?: number }) => post<StudyDetail>("/studies", body),
  updateStudy: (id: string, body: { title?: string; description?: string; status?: string }) => patch<StudyDetail>(`/studies/${id}`, body),
  duplicateStudy: (id: string, title?: string) => post<StudyDetail>(`/studies/${id}/duplicate`, title ? { title } : {}),
  archiveStudy: (id: string) => post<StudyDetail>(`/studies/${id}/archive`),
  unarchiveStudy: (id: string) => post<StudyDetail>(`/studies/${id}/unarchive`),
  versionDiff: (id: string, vid: string, against: string, s?: AbortSignal) => get<VersionDiff>(`/studies/${id}/versions/${vid}/diff`, { against }, s),
  newVersion: (id: string, body: { base_version_id: string; ops: Record<string, unknown>[]; note?: string }) =>
    post<{ version_id: string; version_no: number; content_hash: string; parent_version_id: string }>(`/studies/${id}/versions`, body),

  inventory: (id: string, q: Query, s?: AbortSignal) => get<InventoryResponse>(`/studies/${id}/inventory`, q, s),
  exchange: (id: string, eid: string, q: Query, s?: AbortSignal) => get<ExchangeDetail>(`/studies/${id}/exchanges/${encodeURIComponent(eid)}`, q, s),
  scenarios: (id: string, versionId?: string, s?: AbortSignal) => get<ScenariosResponse>(`/studies/${id}/scenarios`, { version_id: versionId }, s),
  resolvedScenario: (id: string, scid: string, versionId?: string, s?: AbortSignal) =>
    get<ResolvedScenario>(`/studies/${id}/scenarios/${scid}/resolved`, { version_id: versionId }, s),
  saveTemplate: (id: string, scenario_id: string, name?: string) => post<ScenarioTemplate>(`/studies/${id}/templates`, { scenario_id, name }),

  calculate: (id: string, scenario_id?: string, version_id?: string) => post<RunEnvelope<DeterministicResult>>(`/studies/${id}/calculate`, { scenario_id, version_id }),
  runs: (id: string, q: Query = {}, s?: AbortSignal) => get<{ runs: RunSummary[] }>(`/studies/${id}/runs`, q, s),
  run: <R = DeterministicResult>(rid: string, s?: AbortSignal) => get<RunEnvelope<R>>(`/runs/${rid}`, undefined, s),
  compare: (id: string, scenario_a: string, scenario_b: string, version_id?: string) => post<Comparison>(`/studies/${id}/compare`, { scenario_a, scenario_b, version_id }),
  compareRuns: (run_a: string, run_b: string) => post<Comparison>("/compare/runs", { run_a, run_b }),
  spread: (id: string, version_id?: string) => post<SpreadResponse>(`/studies/${id}/spread`, { version_id }),
  supplyChain: (id: string, scenario_id?: string, version_id?: string, s?: AbortSignal) =>
    get<SupplyChainResponse>(`/studies/${id}/supply-chain`, { scenario_id, version_id }, s),
  monteCarlo: (id: string, body: { scenario_id?: string; version_id?: string; runs?: number; seed?: number }) => post<Job>(`/studies/${id}/montecarlo`, body),
  job: (jid: string, s?: AbortSignal) => get<Job>(`/jobs/${jid}`, undefined, s),

  validation: (id: string, scenario_id?: string, version_id?: string, s?: AbortSignal) => get<ValidationReport>(`/studies/${id}/validation`, { scenario_id, version_id }, s),
  reproduce: (id: string, bid: string, scenario_id?: string) => post<ReproduceResult>(`/studies/${id}/benchmarks/${bid}/reproduce`, { scenario_id }),

  exportUrl: (id: string, q: { scenario_id?: string; format: string; mc_run_id?: string; inline?: boolean; version_id?: string }) =>
    buildUrl(`/studies/${id}/export`, { scenario_id: q.scenario_id, format: q.format, mc_run_id: q.mc_run_id, version_id: q.version_id, inline: q.inline ? "1" : undefined }),
  narrative: (id: string, scenario_id?: string, s?: AbortSignal) => get<NarrativeResponse>(`/studies/${id}/narrative`, { scenario_id }, s),

  ingest: (id: string, file: File | Blob, filename: string, mode: "append" | "replace", base_version_id?: string) => {
    const form = new FormData();
    form.append("file", file, filename);
    form.append("mode", mode);
    if (base_version_id) form.append("base_version_id", base_version_id);
    return request<IngestionResponse>("POST", `/studies/${id}/ingest`, { form });
  },
  ingestions: (id: string, s?: AbortSignal) => get<{ ingestions: IngestionRecord[] }>(`/studies/${id}/ingestions`, undefined, s),
  /** Check an inventory file exactly as an import would, without storing it or changing any study. */
  validateInventory: (file: File | Blob, filename: string, mode: "append" | "replace", base_product_system_id?: string) => {
    const form = new FormData();
    form.append("file", file, filename);
    form.append("mode", mode);
    if (base_product_system_id) form.append("base_product_system_id", base_product_system_id);
    return request<InventoryValidation>("POST", "/ingest/validate", { form });
  },

  // cars module (ADR-0014): independent of the study in context
  vehicles: (s?: AbortSignal) => get<VehicleCatalog>("/vehicles", undefined, s),
  vehiclesCompare: (grid: GridScenario, lifetime_km: number, s?: AbortSignal) => get<VehicleComparison>("/vehicles/compare", { grid, lifetime_km }, s),
  vehicleDetail: (id: string, grid: GridScenario, lifetime_km: number, s?: AbortSignal) =>
    get<VehicleDetail>(`/vehicles/${encodeURIComponent(id)}`, { grid, lifetime_km }, s),
  vehicleNetwork: (id: string, grid: GridScenario, lifetime_km: number, s?: AbortSignal) =>
    get<VehicleNetwork>(`/vehicles/${encodeURIComponent(id)}/network`, { grid, lifetime_km }, s),
  // adding cars (ADR-0015): check stores nothing; add and archive are edits
  vehicleCardTemplate: (s?: AbortSignal) => get<VehicleCardTemplate>("/vehicles/card-template", undefined, s),
  checkVehicleCard: (card: VehicleCard, grid: GridScenario, lifetime_km: number, signal?: AbortSignal) =>
    request<VehicleCardCheck>("POST", "/vehicles/check", { body: card, query: { grid, lifetime_km }, signal }),
  addVehicle: (card: VehicleCard) => post<VehicleAdded>("/vehicles", card),
  archiveVehicle: (id: string) => post<{ vehicle_id: string; status: "ARCHIVED" }>(`/vehicles/${encodeURIComponent(id)}/archive`),
  vehicleCard: (id: string, s?: AbortSignal) => get<VehicleCardExport>(`/vehicles/${encodeURIComponent(id)}/card`, undefined, s),

  annotations: (id: string, s?: AbortSignal) => get<{ annotations: Annotation[] }>(`/studies/${id}/annotations`, undefined, s),
  addAnnotation: (id: string, body: { body: string; author?: string; target_type?: string; target_id?: string | null }) => post<Annotation>(`/studies/${id}/annotations`, body),
  setAnnotation: (aid: string, status: "OPEN" | "RESOLVED") => patch<Annotation>(`/annotations/${aid}`, { status }),
  audit: (id: string, s?: AbortSignal) => get<{ events: AuditEvent[] }>(`/studies/${id}/audit`, undefined, s),
};

export type MonteCarloRun = RunEnvelope<MonteCarloResult>;
