// Typed views of the HaritVahan API v1 payloads (packages/contracts/schemas is the source of truth).

export type ProvenanceClass = "INDIAN_PRIMARY" | "INDIAN_ADAPTED" | "GLOBAL_PROXY";
export type CheckStatus = "PASS" | "WARN" | "FAIL" | "INFO";
export type ExchangeStatus = "INCLUDED" | "EXCLUDED" | "UNRESOLVED" | "INACTIVE";

export interface ApiErrorBody { error: { code: string; message: string; details?: unknown } }

export interface Meta {
  product: string;
  api_version: string;
  engine_version: string;
  method_id: string;
  pedigree_version: string;
  factor_library_version: string;
  electricity_model_version: string;
  source_register: { register_version: string; compiled_at: string; compiled_by: string; notes: string };
  defaults: { monte_carlo_runs: number; monte_carlo_seed: number };
  stages: { key: string; label: string; core: boolean }[];
  read_only: boolean;
  data_integrity_statement: string;
}

export interface FunctionalUnit { description: string; quantity: number; unit: string; basis: string; per_kg_reporting?: boolean }
export interface Boundary {
  type: string;
  included_stages: string[];
  excluded_stages: string[];
  gate_description: string;
  eol_extension_available: boolean;
  cut_off_rule?: string;
}
export interface ScenarioRef { scenario_id: string; name: string; kind: string }

export interface StudySummary {
  study_id: string;
  title: string;
  description: string;
  product_system_type: "BATTERY_PACK" | "POWERTRAIN" | string;
  geography: string;
  reference_year: number;
  method_id: string;
  status: "DRAFT" | "IN_REVIEW" | "FINAL" | string;
  created_at: string;
  updated_at: string;
  current_version_id: string;
  archived: boolean;
  synthetic: boolean;
  version_no: number;
  content_hash: string;
  product_system: { id: string; name: string; type: string; chemistry: string | null; functional_unit: FunctionalUnit; boundary: Boundary };
  n_exchanges: number;
  n_scenarios: number;
  baseline_scenario_id: string;
  scenarios: ScenarioRef[];
  last_baseline_total: number | null;
  modified_since_seed: boolean;
}

export interface VersionRecord {
  version_id: string;
  study_id: string;
  version_no: number;
  parent_version_id: string | null;
  content_hash: string;
  note: string;
  created_by: string;
  created_at: string;
}
export interface StudyDetail extends StudySummary { versions: VersionRecord[] }

export interface ScenarioSettings {
  cell_origin: "IMPORTED_CHINA" | "DOMESTIC_INDIA";
  /** Made-in-India pathway (ADR-0016): India-made cathode material and aluminium. Needs domestic cells. */
  material_sourcing: "IMPORTED" | "INDIA_LOCALISED";
  cea_edition: string;
  td_loss_option: string;
  include_non_co2: boolean;
  include_upstream: boolean;
  user_low_carbon_factor: number | null;
  user_low_carbon_justification: string | null;
  domestic_leg_mode: "ROAD" | "RAIL";
  eol_enabled: boolean;
  eol_recovery_option: string;
  electricity_location_override: string | null;
  scope_level_filter: string | null;
}

export interface Scenario {
  scenario_id: string;
  name: string;
  description: string;
  kind: "BASELINE" | "ALTERNATIVE" | "SENSITIVITY";
  settings: ScenarioSettings;
  parameter_overrides: Record<string, number>;
  assumption_owner: string;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  source_ids: string[];
  template_id: string | null;
  notes: string | null;
}

export interface UncertaintySpec {
  kind: string;
  low?: number | null;
  mode?: number | null;
  high?: number | null;
  sigma_ln?: number | null;
  basic_variance?: number | null;
  sd?: number | null;
  justification?: string | null;
  reason_not_quantified?: string | null;
  source_ids?: string[];
}

export interface CeaEdition { edition_id: string; label: string; role: string; fy: string; value: number | null; unit: string; source_id: string; selectable: boolean; note?: string }
export interface TdOption { option_id: string; label: string; value: number; unit: string; source_ids: string[]; default?: boolean; note?: string; uncertainty?: UncertaintySpec }
export interface ElectricityReference {
  cea_editions: CeaEdition[];
  td_loss_options: TdOption[];
  historical_series: { fy: string; value: number; edition: string; source_id: string }[];
  non_co2: { method: string; source_ids: string[]; provenance_class: string };
  upstream: { method: string; uplift_fraction: number; source_ids: string[]; provenance_class: string; double_counting_rule: string };
  loss_formula: string;
  parameters: ResolvedParameter[];
  model_version: string;
  [key: string]: unknown;
}

export interface EolReference {
  convention: string;
  recovery_options: { option_id: string; label: string; value: number; source_ids: string[] }[];
  process_emissions: { param_id: string; label: string; low: number; high: number; source_ids: string[]; [k: string]: unknown };
  [key: string]: unknown;
}

export interface ScenarioTemplate {
  template_id: string;
  name: string;
  kind: string;
  description: string;
  settings: Partial<ScenarioSettings>;
  parameter_overrides: Record<string, number>;
  confidence: string;
  origin?: "USER";
}

export interface ScenariosResponse {
  baseline_scenario_id: string;
  scenarios: Scenario[];
  templates: ScenarioTemplate[];
  electricity: ElectricityReference;
  eol: EolReference;
}

export interface ResolvedParameter {
  param_id: string;
  label: string;
  value: number;
  unit: string;
  data_status: string;
  origin?: string;
  baseline_value?: number | null;
  source_ids: string[];
  uncertainty?: UncertaintySpec;
  overridable?: boolean;
  min_value?: number | null;
  max_value?: number | null;
  notes?: string | null;
  scenario_overridable?: boolean;
}

export interface ChangeRecord { kind: string; key: string; label?: string; unit?: string; from: unknown; to: unknown }

export interface ResolvedScenario {
  scenario: Scenario;
  baseline_scenario_id: string;
  parameters: ResolvedParameter[];
  electricity: Record<string, ElectricityResolved>;
  changes_vs_baseline: { changes: ChangeRecord[]; count: number };
  active_exchanges: string[];
  inactive_exchanges: string[];
}

export interface ElectricityResolved {
  resolved_location: string;
  label: string;
  factor_id: string;
  edition_id?: string;
  edition_label?: string;
  fy?: string;
  original_value: number;
  original_unit: string;
  converted_value?: number;
  converted_unit?: string;
  td_option?: string;
  td_loss_fraction?: number;
  td_formula?: string;
  td_applied?: boolean;
  non_co2: string;
  upstream: string;
  basis: string;
  flags?: string[];
  note?: string;
  source_ids: string[];
}

export interface ContributionComponent {
  component_id: string;
  label: string;
  gas: string;
  unit: string;
  ef_kgco2e_per_unit: number;
  gas_amount_kg: number;
  gwp: number;
  value: number;
  provenance_class: ProvenanceClass;
  source_ids: string[];
  characterisation_basis: string;
}

export interface ExchangeContribution {
  exchange_id: string;
  flow_name: string;
  process_name: string;
  stage: string;
  component_group: string;
  material_key: string | null;
  scope_level: string;
  flow_category: string;
  provenance_class: ProvenanceClass | null;
  data_status: string;
  quantity: number;
  unit: string;
  factor_id: string | null;
  factor_name: string | null;
  ef_total_kgco2e_per_unit: number;
  value: number;
  components: ContributionComponent[];
  source_ids: string[];
  aggregates_stages: string[];
}

export interface Bucket { key: string; label: string; value: number; share: number; exchange_ids?: string[]; note?: string | null; gas_amount_kg?: number }

export interface DeterministicResult {
  kind: "DETERMINISTIC";
  engine: { name: string; version: string; adapter: string };
  method: { id: string; label: string; gwp: Record<string, number> };
  pedigree_version: string;
  factor_library_version: string;
  electricity_model_version: string;
  input_hash: string;
  calculated_at: string;
  product_system: { id: string; type: string; name: string; chemistry: string | null; synthetic: boolean };
  scenario: { id: string; name: string; kind: string; settings: ScenarioSettings; parameter_overrides: Record<string, number> };
  functional_unit: FunctionalUnit;
  boundary: Boundary;
  total: { value: number; unit: string; per: string; label: string };
  cell_level_subtotal: number | null;
  cell_materials_subtotal?: number | null;
  per_kg: { value: number; unit: string; mass_kg: number; [k: string]: unknown } | null;
  contributions: {
    by_exchange: ExchangeContribution[];
    by_stage: Bucket[];
    by_group: Bucket[];
    by_material: Bucket[];
    by_flow_category: Bucket[];
    by_scope_level: Bucket[];
    by_data_status: Bucket[];
    by_gas: Bucket[];
    by_characterisation_basis: Bucket[];
    by_provenance: Bucket[];
    /** The same contributions grouped by where the emission factor alone comes from (ADR-0016). */
    by_factor_origin: Bucket[];
  };
  provenance_share_method: string;
  factor_origin_method: string;
  positive_total: number;
  negative_total: number;
  synthetic_share: number;
  assumption_share: number;
  excluded: { exchange_id: string; flow_name: string; type: string; reason: string; evidence_source_ids: string[]; mass_kg?: number | null; reference_mass_kg?: number | null; mass_share_pct?: number | null }[];
  unresolved: { exchange_id: string; flow_name: string; stage: string; reason: string }[];
  inactive: { exchange_id: string; flow_name: string; reason: string }[];
  electricity: Record<string, ElectricityResolved>;
  parameters_used: ResolvedParameter[];
  reconciliation: { sum_of_contributions: number; total: number; abs_diff: number; tolerance: number; ok: boolean };
  warnings: { code: string; exchange_id?: string; message: string }[];
  blended_framework: boolean;
  eol_extension: EolExtension | null;
  study?: { study_id: string; study_title: string; version_id: string; version_no: number; content_hash: string };
}

export interface EolExtension {
  label: string;
  convention: string;
  recovery_option: { option_id: string; label: string; value: number; source_ids: string[] };
  process_emissions: { value: number; low: number; high: number; fraction_base: number; fraction_range: [number, number]; source_ids: string[]; note: string };
  credits: { exchange_id: string; flow_name: string; material_key: string; mass_kg: number; recovery_rate: number; recovered_kg: number; recycled_input_kg: number; net_scrap_kg: number; primary_factor: number; secondary_factor: number; credit: number; rule: string; source_ids: string[] }[];
  credits_total: number;
  net: number;
  not_credited: { material_keys: string[]; reason: string }[];
  [key: string]: unknown;
}

export interface RunEnvelope<R = DeterministicResult> {
  run_id: string;
  study_id: string;
  version_id: string;
  scenario_id: string;
  kind: "DETERMINISTIC" | "MONTE_CARLO";
  input_hash: string;
  engine_version: string;
  method_id: string;
  settings: Record<string, unknown> | null;
  created_at: string;
  result: R;
}

export interface RunSummary {
  run_id: string;
  study_id: string;
  version_id: string;
  scenario_id: string;
  kind: "DETERMINISTIC" | "MONTE_CARLO";
  input_hash: string;
  engine_version: string;
  method_id: string;
  settings: Record<string, unknown> | null;
  headline: number | null;
  created_at: string;
}

export interface SensitivityRow {
  input_id: string;
  input_type: string;
  label: string;
  exchange_id: string | null;
  factor_id: string | null;
  component_id: string | null;
  param_id: string | null;
  distribution: string;
  base_value: number;
  source_ids: string[];
  spearman_rho: number;
  rho_squared_share: number;
  direction: string;
}

export interface MonteCarloResult {
  kind: "MONTE_CARLO";
  label: string;
  settings: { runs: number; seed: number; sampler: string; numpy_version?: string };
  engine_version: string;
  method_id: string;
  pedigree_version: string;
  input_hash: string;
  deterministic_total: number;
  statistics: { mean: number; median: number; p2_5: number; p5: number; p25: number; p75: number; p95: number; p97_5: number; std: number; min: number; max: number; cv: number };
  cell_level: { p5: number; median: number; p95: number } | null;
  histogram: { bin_edges: number[]; counts: number[] };
  sensitivity: SensitivityRow[];
  sensitivity_method: string;
  n_inputs: number;
  n_stochastic_inputs: number;
  not_quantified: { input_id: string; label: string; reason?: string }[];
  shared_factor_sampling: string;
  scenario: { id: string; name: string };
  unit: string;
  per: string;
  study?: { study_id: string; version_id: string; version_no: number };
}

export interface Job {
  job_id: string;
  kind: string;
  status: "QUEUED" | "RUNNING" | "SUCCEEDED" | "FAILED";
  progress: number;
  run_id: string | null;
  error: string | null;
  params: { study_id: string; version_id: string; scenario_id: string; runs: number; seed: number };
  created_at: string;
  updated_at: string;
  run?: RunEnvelope<MonteCarloResult>;
}

export interface InventoryRow {
  exchange_id: string;
  flow_name: string;
  process_name: string;
  stage: string;
  scope_level: string;
  component_group: string;
  material_key: string | null;
  flow_category: string;
  status: ExchangeStatus;
  status_reason: string | null;
  quantity: number | null;
  unit: string | null;
  original_value: number | null;
  original_unit: string | null;
  quantity_mode: string;
  factor_id: string | null;
  factor_name: string | null;
  geography: string;
  reference_year: number | null;
  provenance_class: ProvenanceClass | null;
  data_status: string;
  source_ids: string[];
  pedigree: Record<string, number> | null;
  uncertainty_kind: string;
  excluded: boolean;
  exclusion_type: string | null;
  value: number | null;
  share: number | null;
  active_when: Record<string, string> | null;
  adaptation_method: string | null;
  global_proxy_reason: string | null;
  future_data_target: string | null;
}

export interface InventoryResponse {
  study_id: string;
  version_id: string;
  scenario_id: string;
  total_rows: number;
  page: number;
  page_size: number;
  rows: InventoryRow[];
  core_total: number;
  filtered: boolean;
  filtered_total: number;
  filtered_share: number | null;
  declared_masses: { cell_mass_kg_per_fu: number | null; pack_mass_kg_per_fu: number | null; product_mass_kg: number | null; mass_balance_tolerance_pct: number; derivation?: string };
  functional_unit: FunctionalUnit;
}

export interface PedigreeDescription {
  scores: Record<string, number>;
  basic_variance: number;
  indicator_variances: Record<string, number>;
  total_variance: number;
  sigma_ln: number;
  gsd: number;
  gsd2_95pct: number;
  version: string;
}

export interface Pedigree { reliability: number; completeness: number; temporal: number; geographical: number; technological: number; geographical_override_reason?: string | null; notes?: string | null }

export interface SourceRecord {
  source_id: string;
  title: string;
  publisher: string;
  authors: string | null;
  year: number | null;
  source_type: string;
  url: string | null;
  doi: string | null;
  access_method: string;
  licence: string;
  redistribution_allowed: boolean;
  allowed_use: string;
  attribution: string;
  publication_date: string | null;
  observation_period: string | null;
  retrieved_at: string;
  version: string | null;
  geography: string | null;
  technology: string | null;
  units: string | null;
  values_used: { key: string; value: number | string; unit: string; locator: string }[];
  known_gaps: string | null;
  limitations: string | null;
  status: string;
  reliability_note: string | null;
  raw_artifact_ref: string | null;
  checksum: string | null;
  origin?: "REGISTER" | "USER";
  usage?: { study_id: string; study_title: string; exchange_id: string; flow_name: string }[];
  factors?: string[];
}

export interface FactorComponentDef {
  component_id: string;
  label: string;
  gas: string;
  unit: string;
  value?: number;
  const?: number;
  weight?: unknown;
  expression?: unknown;
  gwp?: number;
  uncertainty?: UncertaintySpec;
  provenance_class: ProvenanceClass;
  source_ids: string[];
  characterisation_basis: string;
  notes?: string | null;
}

export interface FactorRecord {
  factor_id: string;
  name: string;
  unit: string;
  geography: string;
  reference_year: number;
  data_status: string;
  components: FactorComponentDef[];
  pedigree: Pedigree | null;
  source_ids: string[];
  provenance_hint: string;
  material_key: string | null;
  limitations: string | null;
  licence_note: string | null;
  notes: string | null;
}

export interface ExchangeDefinition {
  exchange_id: string;
  process_id: string;
  process_name: string;
  stage: string;
  flow_name: string;
  flow_category: string;
  scope_level: string;
  component_group: string;
  material_key: string | null;
  quantity: {
    mode: string;
    original_value: number | null;
    original_unit: string | null;
    conversion_method: string | null;
    conversion_factor: number | null;
    canonical_value: number | null;
    canonical_unit: string;
    param?: string | null;
    multiplier?: number | null;
    uncertainty: UncertaintySpec;
    [k: string]: unknown;
  };
  factor_id: string | null;
  geography: string;
  data_geography: string | null;
  reference_year: number | null;
  source_ids: string[];
  retrieved_at: string | null;
  provenance_class: ProvenanceClass | null;
  adaptation: { method: string; parameters: Record<string, unknown>; equation: string | null; references: string[]; original_value_note?: string | null } | null;
  global_proxy: { reason: string; future_data_target: string } | null;
  pedigree: Pedigree | null;
  data_status: string;
  licence_note: string | null;
  limitations: string | null;
  excluded: boolean;
  exclusion: { type: string; reason: string; evidence_source_ids: string[] } | null;
  aggregates_stages: string[];
  active_when: Record<string, string> | null;
  notes: string | null;
}

export interface ExchangeDetail {
  exchange: ExchangeDefinition;
  status: ExchangeStatus;
  status_reason: string | null;
  resolved_quantity: number | null;
  resolved_unit: string | null;
  factor: { factor_id: string; name: string; unit: string; limitations: string | null; pedigree: Pedigree | null; pedigree_description: PedigreeDescription | null; components: FactorComponentDef[] } | null;
  contribution: ExchangeContribution | null;
  parameters: ResolvedParameter[];
  pedigree_description: PedigreeDescription | null;
  provenance_definition: { label: string; short: string; definition: string; requirements: string } | null;
  sources: SourceRecord[];
  annotations: Annotation[];
  total: number;
  scenario_id: string;
  version_id: string;
}

export interface CheckResult {
  check_id: string;
  name: string;
  status: CheckStatus;
  summary: string;
  details: unknown;
  affected: string[];
}

export interface ValidationReport {
  overall: CheckStatus;
  counts: Record<CheckStatus, number>;
  checks: CheckResult[];
  input_hash: string;
  scenario_id: string;
  product_system_id: string;
  run_id?: string;
  version_id?: string;
}

export interface Comparison {
  a: { run_id: string; scenario: { id: string; name: string; kind: string; settings: ScenarioSettings }; product_system: { id: string; type: string; name: string; chemistry: string | null; synthetic: boolean }; total: { value: number; unit: string; per: string; label: string } };
  b: Comparison["a"];
  comparability: { comparable: boolean; blocking: string[]; warnings: string[] };
  deltas: {
    total_a: number;
    total_b: number;
    absolute: number;
    relative: number | null;
    by_exchange: { exchange_id: string; flow_name: string; a: number; b: number; delta: number; stage: string }[];
    by_stage: { key: string; a: number; b: number; delta: number }[];
    reconciles: boolean;
  } | null;
  changed_variables: { changes: ChangeRecord[]; count: number } | null;
}

export interface SpreadResponse {
  study_id: string;
  version_id: string;
  scenarios: {
    scenario_id: string;
    name: string;
    kind: string;
    total: number;
    cell_level_subtotal: number | null;
    provenance: Bucket[];
    unresolved: number;
    eol_net: number | null;
    settings: ScenarioSettings;
    monte_carlo: { p5: number; median: number; p95: number; run_id: string; runs: number; seed: number } | null;
    error?: string;
  }[];
  between_scenario_spread: { min: number; max: number; label: string };
}

export interface Benchmark {
  benchmark_id: string;
  kind: string;
  label: string;
  chemistry: string | null;
  level: string;
  functional_unit: string;
  boundary: string;
  geography: string;
  year: number;
  method: string;
  value?: number | null;
  low?: number | null;
  high?: number | null;
  median?: number | null;
  unit: string;
  source_ids: string[];
  confidence: string;
  applies_to_product_system?: string | null;
  [k: string]: unknown;
}

export interface Annotation {
  annotation_id: string;
  study_id: string;
  version_id: string;
  target_type: string;
  target_id: string | null;
  author: string;
  body: string;
  status: "OPEN" | "RESOLVED";
  created_at: string;
  resolved_at?: string | null;
}

export interface AuditEvent { event_id: number; at: string; actor: string; action: string; entity: string; entity_id: string; detail: string }

export interface NarrativeResponse {
  generator: string;
  paragraphs: { topic: string; text: string; citations: string[] }[];
  bibliography: { source_id: string; title: string; publisher: string; url: string | null }[];
  scenario_id: string;
  run_id: string;
}

export interface SearchResult { type: string; id: string; study_id?: string; label: string; detail?: string }

export interface ImportIssue { row: number | null; code: string; message: string; column?: string | null }
export interface IngestionResponse {
  ingestion_id: string;
  artifact_id: string;
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  promoted_version_id: string | null;
  report: { status: string; rows_total?: number; rows_valid?: number; errors: ImportIssue[]; warnings?: ImportIssue[]; note?: string; [k: string]: unknown };
}
export interface IngestionRecord {
  ingestion_id: string;
  study_id: string;
  artifact_id: string;
  status: string;
  report: IngestionResponse["report"];
  base_version_id: string;
  promoted_version_id: string | null;
  created_at: string;
  [k: string]: unknown;
}

export interface VersionDiff {
  from_version: string;
  to_version: string;
  changes: { kind: string; id: string; label?: string; fields?: string[]; from?: unknown; to?: unknown }[];
}

export interface PedigreeReference {
  version: string;
  variance_table: Record<string, number[]>;
  basic_variance: Record<string, number>;
  criteria: Record<string, string[]>;
  formula: string;
  source_id: string;
  [k: string]: unknown;
}

export interface ProvenanceClassDef { key: ProvenanceClass; label: string; short: string; definition: string; requirements: string }

export interface ImportSchema { columns: { required: string[]; optional: string[] }; template_csv: string; json_format: string }

export interface ReproduceResult {
  benchmark_id: string;
  label: string;
  status: string;
  benchmark_total: number;
  our_total: number;
  gap: number;
  relative_gap: number;
  components: { component: string; benchmark: number; ours: number; gap: number; relative_gap: number; material_keys: string[]; note: string | null }[];
  explanation: string[];
  matching: { benchmark_id: string; status: string; checks: { dimension: string; ours: unknown; benchmark: unknown; match: boolean; note?: string }[]; blocking: string[] };
  scenario_used: Scenario;
  source_ids: string[];
  result_input_hash: string;
}

// ---------- Supply-chain network (ADR-0013) ----------
export interface SupplyChainNode {
  id: string;
  kind: "material" | "component" | "energy" | "freight" | "hub" | "gate";
  label: string;
  exchange_id: string | null;
  stage: string | null;
  status: "INCLUDED" | "EXCLUDED" | "UNRESOLVED" | "HUB";
  /** Own contribution; null for ghost (excluded or unresolved) nodes, never zero. */
  value: number | null;
  /** Own contribution plus everything flowing in. */
  throughput: number;
  share: number | null;
  provenance_class: string | null;
  data_status: string | null;
  region: string | null;
  region_label: string;
  mode: "sea" | "rail" | "road" | "air" | null;
  route: string | null;
  reason: string | null;
  source_ids: string[];
  target: string | null;
  n_inputs: number;
  /** Optional short card title (cars module); overrides the title derived from kind and label. */
  title?: string | null;
  subtitle?: string | null;
}

export interface SupplyChainEdge { source: string; target: string; value: number; kind: "material" | "energy" | "freight" | "product"; ghost: boolean }

export interface SupplyChainResponse {
  study_id: string;
  version_id: string;
  scenario_id: string;
  scenario_name: string;
  unit: string;
  functional_unit: { description: string; [k: string]: unknown };
  synthetic: boolean;
  product_system_type: "BATTERY_PACK" | "ELECTRIC_POWERTRAIN" | "VEHICLE";
  cell_origin: string | null;
  total: number;
  gate_throughput: number;
  reconciles: boolean;
  method_note: string;
  nodes: SupplyChainNode[];
  edges: SupplyChainEdge[];
  inactive: { exchange_id: string; label: string; reason: string | null }[];
  /** Cars module: name of the root node (default "Factory gate"), unit used on cards, and what the network shows. */
  gate_label?: string;
  display_unit?: "kg" | "t";
  network_kind?: string;
}

export interface InventoryValidation {
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  filename: string;
  mode: "append" | "replace";
  stored: false;
  report: IngestionResponse["report"];
  preview: { exchange_id: string; flow_name: string; stage: string | null; flow_category: string | null; provenance_class: string | null; data_status: string | null }[];
}

// ---------------------------------------------------------------------------------------------- cars module (ADR-0014)
export type Powertrain = "BEV" | "HEV" | "PETROL" | "DIESEL" | "CNG";
export type CarGroup = "electric" | "hybrid" | "combustion";
export type GridScenario = "today" | "decarbonising" | "solar";

export interface CarInput { label: string; value: number; source_id?: string | null; key?: string; raw?: number; raw_unit?: string; locator?: string; factor_ref?: string; parts?: CarInput[] }

/** A resolved input with its range and provenance. */
export interface CarValue {
  value: number;
  unit: string | null;
  low: number | null;
  high: number | null;
  provenance_class: string | null;
  data_status: "SOURCED" | "ASSUMPTION";
  source_ids: string[];
  note: string | null;
  derivation: string | null;
  inputs: CarInput[];
}
export interface CarSpec extends CarValue { label: string }
/** Why a car is in the comparison. Cars added in the workbench may have no sales figure (value and source_id null). */
export interface CarSelection { label: string; value: number | null; unit: string | null; source_id: string | null }
/** REGISTER = the team's curated list; USER = added in the workbench (ADR-0015). */
export type CarOrigin = "REGISTER" | "USER";
export interface CarAdded { at: string; via: string; card_version: number }

export interface CarCatalogEntry {
  id: string; name: string; brand: string; maker: string; model: string; variant: string;
  powertrain: Powertrain; powertrain_label: string; group: CarGroup; segment: string;
  selection: CarSelection; chemistry: string | null; tyre_size: string; specs: CarSpec[]; origin: CarOrigin; added: CarAdded | null;
}

export interface VehicleCatalog {
  dataset_version: string;
  statement: string;
  selection: { rule: string; note: string };
  functional_unit: { description: string; unit: string; also_reported: string };
  boundary: { included: string[]; separate: string[]; excluded: string[] };
  grid_scenarios: { id: GridScenario; label: string; description: string; source_ids: string[] }[];
  real_world_rule: string;
  vehicles: CarCatalogEntry[];
  limits: { lifetime_km: [number, number]; runs: [number, number]; grids: GridScenario[] };
}

export interface CarPerKm { battery: number; vehicle: number; use: number; maintenance: number; total: number }
export interface CarMaterialUse { material: string; label: string; mass_kg: number; kg_co2e: number | null; factor: number | null }
export interface CarComponent { component: string; label: string; group: "powertrain" | "body" | "interior" | "assembly"; mass_kg: number; kg_co2e: number; materials?: CarMaterialUse[] }
export interface CarEolMaterial { material: string; label: string; mass_kg: number; recovery_rate: number; recovered_kg: number; lost_kg: number; share_of_kerb: number }
export interface CarEol {
  index: number; recovered_kg: number; lost_kg: number; kerb_kg: number; credit_kg: number; credit_g_per_km: number;
  by_material: CarEolMaterial[];
  by_component?: { component: string; label: string; mass_kg: number; recovered_kg: number; index: number }[];
  credit?: { material: string; label: string; net_scrap_kg: number; credit_kg: number; primary: number; secondary: number; recycled_content: number; source_ids: string[] }[];
  not_credited?: string[];
  method?: string;
}
export interface CarConsumption {
  unit: "km/kWh" | "km/l" | "km/kg"; real_world: number; low: number; high: number; claimed: number; claimed_raw: number; claimed_unit: string;
  cycle: string; claimed_to_real: number; method: string | null; inputs: CarInput[]; provenance_class: string | null;
  data_status: "SOURCED" | "ASSUMPTION"; note: string | null; source_ids: string[];
}
export interface CarRow {
  id: string; name: string; brand: string; model: string; variant: string; maker: string;
  powertrain: Powertrain; powertrain_label: string; group: CarGroup; segment: string; kerb_kg: number;
  battery_kwh: number | null; chemistry: string | null; selection: CarSelection; origin: CarOrigin; added: CarAdded | null;
  per_km: CarPerKm;
  lifetime_kg: { battery: number; vehicle: number; assembly: number; production: number; use: number; maintenance: number; total: number };
  components: CarComponent[];
  use_detail: { parts_g_per_km: Record<string, number>; consumption: CarConsumption; energy_per_km: number; energy_unit: string };
  maintenance_kg: { tyres: number; battery_12v: number; oil_fluids: number };
  end_of_life: CarEol;
  uncertainty?: { p5: number; p50: number; p95: number; mean: number; std: number };
}
export interface CarGrid {
  id: GridScenario; label: string; description: string; factor_kg_per_kwh: number; today_factor_kg_per_kwh: number; td_loss: number;
  edition: string; decline_per_year: number; years: number; charging_efficiency: number; source_ids: string[];
}
export interface CarCheck { id: string; label: string; status: "PASS" | "WARN" | "FAIL"; rows: Record<string, unknown>[]; source_ids: string[]; note?: string }
export interface CarPair { ev: string; other: string; p_ev_lower: number; breakeven_km: number | null }
export interface VehicleComparison {
  dataset_version: string;
  statement: string;
  functional_unit: VehicleCatalog["functional_unit"];
  boundary: VehicleCatalog["boundary"];
  settings: { grid: GridScenario; lifetime_km: number; runs: number; seed: number; annual_km: number };
  grid: CarGrid;
  vehicles: (CarRow & { uncertainty: NonNullable<CarRow["uncertainty"]> })[];
  curves: { unit: string; km: number[]; series: Record<string, [number, number][]> };
  pairs: CarPair[];
  monte_carlo: { runs: number; seed: number; sampler: string };
  checks: CarCheck[];
  packs: Record<"LFP" | "NMC811", { value: number; low: number; high: number; product_system_id: string; unit: string; scenario: string; provenance_class?: string; provenance_shares?: Record<string, number> }>;
  assembly: CarValue;
  real_world_rule: string;
  peer_ratio: { mean: number; min: number; max: number };
}
export interface VehicleDetail extends CarRow {
  material_factors: (CarValue & { material: string; label: string; recovery: number; recovery_source_ids: string[] })[];
  specs: CarSpec[];
  assembly: CarValue;
  grid: CarGrid;
  settings: { grid: GridScenario; lifetime_km: number };
  battery_factor?: { basis: string; value: number; unit?: string; low?: number; high?: number; overhead?: number; source_ids: string[]; note: string; product_system_id?: string;
    provenance_class?: string; provenance_shares?: Record<string, number> } | null;
  fuel?: { e20_share: number; wtt_oil_g_mj: number; cng_wtt_g_mj: number; ethanol_g_mj: number; source_ids: string[] } | null;
}
export interface VehicleNetwork extends SupplyChainResponse {
  subject: { id: string; name: string; powertrain: Powertrain; powertrain_label: string };
  settings: { grid: GridScenario; lifetime_km: number };
}

// ------------------------------------------------------------------------------------- car cards (ADR-0015)
export type CardSourceKind = "manufacturer" | "road_test" | "listing" | "overseas";
export type CardStep = "car" | "sources" | "figures";
/** A document the car's figures come from: a new one, or one already in the source register (`existing`). */
export interface CardSource { ref: string; existing?: string | null; title?: string; publisher?: string; year?: number | null; url?: string; kind?: CardSourceKind | "" }
/** A figure as its source gives it: value, unit, which source (by ref) and where in it. */
export interface CardFigure { value: number | null; unit: string; source: string; where: string; low?: number | null; high?: number | null; cycle?: string; label?: string }
export interface VehicleCard {
  card_version: number; powertrain: Powertrain; brand: string; model: string; variant: string; maker?: string; segment: string;
  chemistry?: string; drivetrain?: "standard" | "suv"; tyre_size: string;
  sources: CardSource[]; figures: Record<string, CardFigure>; real_world: CardFigure[];
  selection?: { label?: string; value?: number | null; unit?: string; source?: string; where?: string } | null;
}
export interface CardError { step: CardStep; field: string; message: string }
export interface VehicleCardTemplate {
  card_version: number;
  powertrains: { id: Powertrain; label: string }[];
  source_kinds: { id: CardSourceKind; label: string; provenance_class: string }[];
  figures: { key: string; label: string; for: Powertrain[]; units: Partial<Record<Powertrain, string[]>>; range: Partial<Record<Powertrain, [number, number]>> }[];
  real_world_units: Record<Powertrain, string[]>;
  max_real_world: number; max_sources: number;
  chemistries: Partial<Record<Powertrain, string[]>>;
  drivetrains: { id: "standard" | "suv"; label: string }[];
  tyre_rims: number[]; default_cycle: Record<Powertrain, string>; defaults: string;
  blank_cards: Record<Powertrain, VehicleCard>;
}
export interface CardPreview {
  vehicle: CarRow; specs: CarSpec[]; consumption: CarConsumption; glider_share: number; glider_ok: boolean;
  rank: number; of: number; grid: CarGrid; settings: { grid: GridScenario; lifetime_km: number }; lowest: string | null;
}
export interface VehicleCardCheck {
  ok: boolean; errors: CardError[]; warnings: string[]; vehicle_id?: string; name?: string; new_sources?: string[]; preview?: CardPreview;
}
export interface VehicleAdded { vehicle_id: string; name: string; status: "ACTIVE"; new_sources: string[]; warnings: string[]; preview: CardPreview; note: string }
export interface VehicleCardExport {
  vehicle_id: string; name: string; status: "ACTIVE" | "ARCHIVED"; added_at: string; card: VehicleCard;
  entry: Record<string, unknown>; values: { source_id: string; key: string; value: number; unit: string; locator: string }[];
  sources: SourceRecord[]; promotion: string;
}
