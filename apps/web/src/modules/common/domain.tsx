// Domain vocabulary shared by feature modules (owned by the shell owner; feature agents request changes via work orders).
import type { ReactNode } from "react";
import { SourceBadge } from "../../components";
import type { Option, Tone } from "../../components";
import { useWorkbench } from "../../app/workbench";
import { humanise, stageLabel } from "../../lib/format";
import type { DeterministicResult } from "../../services/types";

export function provTone(cls: string | null | undefined, synthetic = false): Tone {
  if (synthetic) return "SYN";
  return cls === "INDIAN_PRIMARY" ? "IP" : cls === "INDIAN_ADAPTED" ? "IA" : cls === "GLOBAL_PROXY" ? "GP" : "none";
}

export const STAGE_ORDER = ["RAW_MATERIAL_EXTRACTION", "MATERIAL_PROCESSING", "CELL_COMPONENT_MANUFACTURE", "PACK_POWERTRAIN_ASSEMBLY", "INBOUND_LOGISTICS"];
export const EXTENSION_STAGES = ["USE_PHASE", "MAINTENANCE", "END_OF_LIFE"];

export const STAGE_OPTIONS: Option[] = STAGE_ORDER.map((k) => ({ value: k, label: stageLabel(k) }));
export const PROV_OPTIONS: Option[] = [
  { value: "INDIAN_PRIMARY", label: "Indian Primary (IP)" },
  { value: "INDIAN_ADAPTED", label: "Indian Adapted (IA)" },
  { value: "GLOBAL_PROXY", label: "Global Proxy (GP)" },
];
export const STATUS_OPTIONS: Option[] = [
  { value: "INCLUDED", label: "Included" },
  { value: "EXCLUDED", label: "Excluded (documented)" },
  { value: "UNRESOLVED", label: "Unresolved" },
  { value: "INACTIVE", label: "Inactive in scenario" },
];
export const SCOPE_OPTIONS: Option[] = [
  { value: "CELL", label: "Cell" },
  { value: "PACK", label: "Pack" },
  { value: "POWERTRAIN", label: "Powertrain" },
  { value: "LOGISTICS", label: "Logistics" },
];

/** "kg CO₂e" with a real subscript. */
export function Co2e({ unit = "kgCO2e" }: { unit?: string }) {
  const parts = unit.split("CO2");
  if (parts.length < 2) return <>{unit}</>;
  return <>{parts[0].replace(/kg$/, "kg ")}CO<sub>2</sub>{parts[1]}</>;
}

/** Short functional-unit phrase for axis titles and table units. */
export function fuShort(r: Pick<DeterministicResult, "functional_unit" | "product_system"> | null | undefined): string {
  if (!r) return "per functional unit";
  if (r.functional_unit.unit === "kWh") return "per kWh pack";
  return "per powertrain";
}

export function resultUnitText(r: Pick<DeterministicResult, "functional_unit" | "product_system"> | null | undefined): string {
  return `kgCO2e ${fuShort(r)}`;
}

export function boundaryText(r: Pick<DeterministicResult, "boundary"> | null | undefined): string {
  if (!r) return "Cradle-to-gate";
  return `${humanise(r.boundary.type).replace("Cradle to gate", "Cradle-to-gate")}, ${r.boundary.included_stages.length} stages`;
}

/** Source chip wired to the evidence drawer. */
export function SourceLink({ id }: { id: string }) {
  const wb = useWorkbench();
  return <SourceBadge id={id} onOpen={(sid) => wb.openDrill({ kind: "source", id: sid })} user={id.startsWith("SRC-USER")} />;
}

export function SourceList({ ids, empty = "No source recorded" }: { ids: string[] | null | undefined; empty?: string }) {
  if (!ids || ids.length === 0) return <span className="muted">{empty}</span>;
  return <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 4 }}>{ids.map((id) => <SourceLink key={id} id={id} />)}</span>;
}

/** Inline button that opens an exchange in the evidence drawer. */
export function ExchangeLink({ id, children }: { id: string; children?: ReactNode }) {
  const wb = useWorkbench();
  return (
    <button type="button" className="hv-link" onClick={() => wb.openDrill({ kind: "exchange", id })} data-exchange={id}>
      {children ?? id}
    </button>
  );
}

export const SETTING_LABELS: Record<string, string> = {
  cell_origin: "Cell origin",
  material_sourcing: "Cell materials",
  cea_edition: "CEA edition",
  td_loss_option: "T&D loss assumption",
  include_non_co2: "Grid CH₄ and N₂O",
  include_upstream: "Upstream fuel chain",
  user_low_carbon_factor: "Low-carbon site factor",
  user_low_carbon_justification: "Low-carbon justification",
  domestic_leg_mode: "Domestic freight mode",
  eol_enabled: "End-of-life extension",
  eol_recovery_option: "EOL recovery target",
  electricity_location_override: "Electricity location override",
  scope_level_filter: "Scope filter",
};

export const VALUE_LABELS: Record<string, string> = {
  IMPORTED_CHINA: "Imported cells (China)",
  DOMESTIC_INDIA: "Domestic cells (India)",
  IMPORTED: "Imported cell materials",
  INDIA_LOCALISED: "Made in India: cathode material and aluminium",
  CEA_V22_FY2025_26: "CEA v22.0, FY 2025-26",
  CEA_V21_FY2024_25: "CEA v21.0, FY 2024-25",
  CEA_V20_FY2023_24: "CEA v20.0, FY 2023-24",
  CEA_CONSERVATIVE_EXCL_RE: "Conservative excl. RE (blocked)",
  USER_LOW_CARBON_SITE: "User low-carbon site (assumption)",
  ALL_INDIA_TD_2022_23: "All-India T&D 17.7%",
  HV_TRANSMISSION_ONLY_2023_24: "HV transmission only",
  NONE_GENERATION_BASIS: "None (generation basis)",
  ROAD: "Road",
  RAIL: "Rail",
  BWMR_2024_25_70: "BWMR 70%",
  BWMR_2025_26_80: "BWMR 80%",
  BWMR_2026_27_90: "BWMR 90%",
  DE_BENCHMARK: "Germany (benchmark)",
};

export function settingValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "none";
  if (typeof v === "boolean") return v ? "on" : "off";
  if (typeof v === "string") return VALUE_LABELS[v] ?? humanise(v);
  return String(v);
}

/** Plain statement of the data basis behind a result chart (never implies proxies are measurements). */
export function basisText(r: DeterministicResult): string {
  const share = (k: string) => r.contributions.by_provenance.find((b) => b.key === k)?.share ?? 0;
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  if (r.product_system.synthetic) return "Synthetic placeholder values for schema testing. Not measured, not a result.";
  const bits = [`${pct(share("GLOBAL_PROXY"))} global proxy`, `${pct(share("INDIAN_ADAPTED"))} Indian-adapted`, `${pct(share("INDIAN_PRIMARY"))} Indian primary`];
  return `Modelled from literature and database factors (${bits.join(", ")}, weighted by contribution). Bars are textured by provenance; none of these values is a plant measurement.`;
}

export function chartContext(r: DeterministicResult) {
  return {
    unit: resultUnitText(r).replace("kgCO2e", "kg CO₂e"),
    scenario: r.scenario.name,
    boundary: boundaryText(r),
    method: `${r.method.id}, engine ${r.engine.version}`,
  };
}

/** Short label for a stage whose value is zero for a documented reason (never shown as a bare 0). */
export function stageZeroLabel(note: string | null | undefined): string | null {
  if (!note) return null;
  if (/unresolved/i.test(note)) return `unresolved, excluded (${(note.match(/:\s*(.+?)\.?$/)?.[1] ?? "").trim()})`;
  if (/aggregated/i.test(note)) return "inside material datasets";
  return note;
}
