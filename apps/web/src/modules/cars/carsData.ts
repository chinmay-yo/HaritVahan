// Cars module helpers (ADR-0014): ordering, defaults and plain-language findings. Display logic only; every number comes
// from the API (lca_core.vehicles), which owns all LCA arithmetic.
import type { CarGroup, CarPair, CarRow, GridScenario, Powertrain, VehicleComparison } from "../../services/types";

export const PHASES = [
  { key: "battery", label: "Battery production", short: "Battery", token: "var(--phase-battery)" },
  { key: "vehicle", label: "Rest of the car's production", short: "Car production", token: "var(--phase-vehicle)" },
  { key: "use", label: "Driving: fuel or electricity", short: "Driving", token: "var(--phase-use)" },
  { key: "maintenance", label: "Maintenance", short: "Maintenance", token: "var(--phase-maint)" },
] as const;
export type PhaseKey = (typeof PHASES)[number]["key"];

export const GROUPS: { key: CarGroup; label: string }[] = [
  { key: "electric", label: "Electric" },
  { key: "hybrid", label: "Strong hybrid" },
  { key: "combustion", label: "Petrol, diesel and CNG" },
];

export const GRID_OPTIONS: { value: GridScenario; label: string }[] = [
  { value: "today", label: "Today's grid" },
  { value: "decarbonising", label: "Decarbonising grid" },
  { value: "solar", label: "Rooftop solar" },
];

export const LIFETIMES = [100_000, 150_000, 200_000, 250_000];
export const DEFAULT_LIFETIME = 150_000;

export const POWERTRAIN_ICON: Record<Powertrain, string> = { BEV: "plug", HEV: "hybrid", PETROL: "pump", DIESEL: "pump", CNG: "cylinder" };

/** 150000 -> "1.5 lakh km", the way distances are usually said in India. */
export function lakhText(km: number): string {
  const l = km / 100_000;
  return `${Number.isInteger(l) ? l : l.toFixed(1)} lakh km`;
}

/** Settings carried in the URL (?grid=&life=&car=&vs=). Unknown values fall back to the defaults. */
export function carSettings(q: Record<string, string>): { grid: GridScenario; lifetime: number } {
  const grid = (GRID_OPTIONS.some((g) => g.value === q.grid) ? q.grid : "today") as GridScenario;
  const life = Number(q.life);
  return { grid, lifetime: LIFETIMES.includes(life) ? life : DEFAULT_LIFETIME };
}

/** Rows grouped by powertrain family, lowest lifetime emissions first within each group. */
export function groupRows<T extends Pick<CarRow, "group" | "per_km" | "id">>(rows: T[]): { group: (typeof GROUPS)[number]; rows: T[] }[] {
  return GROUPS.map((g) => ({ group: g, rows: rows.filter((r) => r.group === g.key).sort((a, b) => a.per_km.total - b.per_km.total || a.id.localeCompare(b.id)) }))
    .filter((g) => g.rows.length > 0);
}

/** The selected car, falling back to the first electric car. */
export function selectedCar<T extends Pick<CarRow, "id" | "group">>(rows: T[], id: string | undefined): T | undefined {
  return rows.find((r) => r.id === id) ?? rows.find((r) => r.group === "electric") ?? rows[0];
}

/** Default comparison partner: from the other side (EV against non-EV and vice versa), the car closest in kerb weight. */
export function defaultComparator<T extends Pick<CarRow, "id" | "group" | "kerb_kg">>(rows: T[], car: T | undefined, requested?: string): T | undefined {
  if (!car) return undefined;
  const asked = rows.find((r) => r.id === requested && r.id !== car.id);
  if (asked) return asked;
  const pool = rows.filter((r) => (car.group === "electric" ? r.group !== "electric" : r.group === "electric"));
  return [...pool].sort((a, b) => Math.abs(a.kerb_kg - car.kerb_kg) - Math.abs(b.kerb_kg - car.kerb_kg) || a.id.localeCompare(b.id))[0];
}

export function pairFor(pairs: CarPair[], a: string, b: string): (CarPair & { flipped: boolean }) | undefined {
  const p = pairs.find((x) => x.ev === a && x.other === b);
  if (p) return { ...p, flipped: false };
  const q = pairs.find((x) => x.ev === b && x.other === a);
  return q ? { ...q, flipped: true } : undefined;
}

/** Distances in the Indian grouping used across the workbench (1,50,000 km), rounded to the nearest 1,000 km. */
export const kmText = (v: number) => `${(Math.round(v / 1000) * 1000).toLocaleString("en-IN")} km`;

/** One sentence on when (or whether) the electric car of a pair catches up with the other car. */
export function breakevenSentence(pair: CarPair | undefined, ev: Pick<CarRow, "name">, other: Pick<CarRow, "name">): string {
  if (!pair) return "";
  if (pair.breakeven_km === null) return `The ${ev.name} does not catch up with the ${other.name} within ${kmText(600_000)} on this grid.`;
  if (pair.breakeven_km === 0) return `The ${ev.name} starts lower than the ${other.name} and stays lower.`;
  return `The ${ev.name} pays back its larger production footprint against the ${other.name} after about ${kmText(pair.breakeven_km)}.`;
}

/** Sequential level 1–5 for a value within [lo, hi]. */
export function seqLevel(v: number, lo: number, hi: number): 1 | 2 | 3 | 4 | 5 {
  if (!(hi > lo)) return 3;
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return (Math.min(4, Math.floor(t * 5)) + 1) as 1 | 2 | 3 | 4 | 5;
}

export function gkm(v: number): string {
  return `${Math.round(v).toLocaleString("en-IN")} g/km`;
}

export function tonnes(kg: number, digits = 1): string {
  return `${(kg / 1000).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })} t`;
}

/** Plain, neutral findings computed from the comparison (no adjectives that the numbers do not carry). */
export function findings(cmp: Pick<VehicleComparison, "vehicles" | "grid" | "settings">): string[] {
  const rows = [...cmp.vehicles].sort((a, b) => a.per_km.total - b.per_km.total);
  if (!rows.length) return [];
  const out: string[] = [];
  const low = rows[0];
  const high = rows[rows.length - 1];
  out.push(`Lowest over ${kmText(cmp.settings.lifetime_km)}: ${low.name} at ${gkm(low.per_km.total)}; highest: ${high.name} at ${gkm(high.per_km.total)}.`);
  const evs = rows.filter((r) => r.group === "electric");
  const others = rows.filter((r) => r.group !== "electric");
  if (evs.length && others.length) {
    const ev = evs[0];
    const beaten = others.filter((o) => ev.per_km.total < o.per_km.total).length;
    out.push(`The lowest electric car, the ${ev.name} (${gkm(ev.per_km.total)}), is below ${beaten} of the ${others.length} hybrid and combustion cars.`);
    const prodShare = evs.reduce((a, r) => a + (r.per_km.battery + r.per_km.vehicle) / r.per_km.total, 0) / evs.length;
    out.push(`Production is ${Math.round(prodShare * 100)}% of an electric car's lifetime emissions on average here; the battery alone is ${Math.round((evs.reduce((a, r) => a + r.per_km.battery / r.per_km.total, 0) / evs.length) * 100)}%.`);
  }
  // Driving alone, computed for the chosen grid: the cleanest-running electric car against the cleanest-running other car.
  const byUse = (a: { per_km: { use: number } }, b: { per_km: { use: number } }) => a.per_km.use - b.per_km.use;
  const e = [...evs].sort(byUse)[0];
  const c = [...others].sort(byUse)[0];
  if (e && c) {
    out.push(`Driving alone, the ${e.name} emits ${gkm(e.per_km.use)} from electricity at ${cmp.grid.factor_kg_per_kwh.toFixed(2)} kg CO₂e per kWh${cmp.grid.id === "decarbonising" ? ` (the average over ${cmp.grid.years.toFixed(1)} years of a grid falling ${(cmp.grid.decline_per_year * 100).toFixed(1)}% a year)` : ""}; the ${c.name} emits ${gkm(c.per_km.use)} from its fuel.`);
  }
  return out;
}

/** "MG Windsor EV" -> two lines for compact cards. */
export function cardName(r: Pick<CarRow, "brand" | "model">): [string, string] {
  return [r.brand, r.model];
}

/** Columns of the component heat map. Every production component falls in exactly one column, so a row adds up to the
 *  car's production footprint (assembly energy and first-fill fluids included). */
export const COMPONENT_COLUMNS = [
  { key: "battery", label: "Traction battery", parts: ["traction_battery"] },
  { key: "motor", label: "Motor or engine", parts: ["edu", "engine"] },
  { key: "driveline", label: "Gearbox, e-axle and power electronics", parts: ["gearbox", "etransaxle", "pcu", "hv_kit"] },
  { key: "fuel", label: "Fuel tank and exhaust", parts: ["fuel_exhaust"] },
  { key: "body", label: "Body and glass", parts: ["body", "glazing"] },
  { key: "chassis", label: "Chassis and suspension", parts: ["chassis"] },
  { key: "wheels", label: "Wheels and tyres", parts: ["wheels"] },
  { key: "cabin", label: "Interior, wiring and air-con", parts: ["interior", "electrical", "hvac"] },
  { key: "assembly", label: "Assembly and fluids", parts: ["fluids"] },
] as const;

/** kg CO2e per heat-map column for one car (assembly energy is added to the last column). */
export function componentCells(r: Pick<CarRow, "components" | "lifetime_kg">): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const col of COMPONENT_COLUMNS) {
    const parts = r.components.filter((c) => (col.parts as readonly string[]).includes(c.component));
    out[col.key] = parts.length ? parts.reduce((a, c) => a + c.kg_co2e, 0) : null;
  }
  out.assembly = (out.assembly ?? 0) + r.lifetime_kg.assembly;
  return out;
}

/** Heat-map steps in kg CO2e, each about 2.5 times the one before, so a 5 t battery and a 1 t body do not share a shade. */
export const HEAT_EDGES_KG = [150, 400, 1000, 2500];

export function binOf(v: number, edges: number[]): 1 | 2 | 3 | 4 | 5 {
  let i = 0;
  while (i < edges.length && v >= edges[i]) i++;
  return (i + 1) as 1 | 2 | 3 | 4 | 5;
}
