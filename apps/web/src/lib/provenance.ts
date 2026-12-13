// Provenance dye vocabulary — colour is always paired with a texture and a text code (never colour alone).

export type ProvKey = "INDIAN_PRIMARY" | "INDIAN_ADAPTED" | "GLOBAL_PROXY" | "SYNTHETIC";

export interface ProvMeta {
  key: ProvKey;
  label: string;
  code: string;
  dye: string;
  tint: string;
  pattern: string;
  texture: string;
  definition: string;
}

export const PROVENANCE: Record<ProvKey, ProvMeta> = {
  INDIAN_PRIMARY: {
    key: "INDIAN_PRIMARY", label: "Indian Primary", code: "IP", dye: "var(--dye-ip)", tint: "var(--dye-ip-tint)",
    pattern: "url(#hv-solid-ip)", texture: "solid",
    definition: "A traceable Indian measurement or dataset directly supports the exchange.",
  },
  INDIAN_ADAPTED: {
    key: "INDIAN_ADAPTED", label: "Indian Adapted", code: "IA", dye: "var(--dye-ia)", tint: "var(--dye-ia-tint)",
    pattern: "url(#hv-hatch-ia)", texture: "hatched",
    definition: "A global or secondary value adjusted with a documented Indian parameter.",
  },
  GLOBAL_PROXY: {
    key: "GLOBAL_PROXY", label: "Global Proxy", code: "GP", dye: "var(--dye-gp)", tint: "var(--dye-gp-tint)",
    pattern: "url(#hv-dots-gp)", texture: "dotted",
    definition: "A global value used because no defensible Indian replacement exists yet.",
  },
  SYNTHETIC: {
    key: "SYNTHETIC", label: "Synthetic", code: "SYN", dye: "var(--dye-syn)", tint: "var(--dye-syn-tint)",
    pattern: "url(#hv-cross-syn)", texture: "cross-hatched",
    definition: "A placeholder for schema and UI testing — never an observed value.",
  },
};

export const PROV_ORDER: ProvKey[] = ["INDIAN_PRIMARY", "INDIAN_ADAPTED", "GLOBAL_PROXY"];

export function provMeta(key: string | null | undefined): ProvMeta | null {
  if (!key) return null;
  return (PROVENANCE as Record<string, ProvMeta>)[key] ?? null;
}

/** Normalise shares that should add to 1 (display guard; the engine already reconciles). */
export function normaliseShares(rows: { key: string; share: number }[]): { key: string; share: number }[] {
  const total = rows.reduce((a, r) => a + Math.max(0, r.share), 0);
  if (total <= 0) return rows.map((r) => ({ ...r, share: 0 }));
  return rows.map((r) => ({ ...r, share: Math.max(0, r.share) / total }));
}

export const STATUS_GLYPH: Record<string, string> = { PASS: "✓", WARN: "!", FAIL: "✕", INFO: "i" };
