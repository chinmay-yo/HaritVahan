// Display formatting only — no LCA arithmetic happens in the UI (agents.md §6.4).

export function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Significant-figure formatting for small or mixed-magnitude quantities. */
export function fmtSig(v: number | null | undefined, sig = 4): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  if (v === 0) return "0";
  const abs = Math.abs(v);
  if (abs >= 1e5 || abs < 1e-4) return v.toExponential(sig - 1);
  const digits = Math.max(0, sig - 1 - Math.floor(Math.log10(abs)));
  return v.toLocaleString("en-IN", { maximumFractionDigits: Math.min(digits, 8), minimumFractionDigits: 0 });
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function fmtSigned(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const s = Math.abs(v).toFixed(digits);
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

/** Human labels for enumerations, e.g. CELL_COMPONENT_MANUFACTURE → "Cell component manufacture". */
export function humanise(key: string | null | undefined): string {
  if (!key) return "—";
  const s = key.toLowerCase().replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const STAGE_SHORT: Record<string, string> = {
  RAW_MATERIAL_EXTRACTION: "Extraction",
  MATERIAL_PROCESSING: "Material processing",
  CELL_COMPONENT_MANUFACTURE: "Cell & component manufacture",
  PACK_POWERTRAIN_ASSEMBLY: "Pack assembly",
  INBOUND_LOGISTICS: "Inbound logistics",
  USE_PHASE: "Use phase",
  MAINTENANCE: "Maintenance",
  END_OF_LIFE: "End of life",
};

export function stageLabel(key: string): string {
  return STAGE_SHORT[key] ?? humanise(key);
}

export function shortHash(h: string | null | undefined, n = 10): string {
  return h ? h.slice(0, n) : "—";
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
