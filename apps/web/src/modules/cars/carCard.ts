// Car cards (ADR-0015): the form state behind "Add a car", converted to and from the JSON card the API checks. Display
// and form logic only: the API (lca_core.vehicles.drafts) owns the rules, ranges and every number in the result. The
// template it serves names the figures, units and choices for each powertrain, so nothing here hard-codes them.
import type { CardError, CardSourceKind, CardStep, Powertrain, VehicleCard, VehicleCardTemplate } from "../../services/types";

export interface DraftFigure { value: string; unit: string; source: string; where: string; low: string; high: string; cycle: string; label: string }
export interface DraftSource { ref: string; existing: string; title: string; publisher: string; year: string; url: string; kind: CardSourceKind | "" }
export interface Draft {
  powertrain: Powertrain; brand: string; model: string; variant: string; segment: string;
  chemistry: string; drivetrain: "standard" | "suv"; tyre_size: string;
  sources: DraftSource[]; figures: Record<string, DraftFigure>; real_world: DraftFigure[];
  /** Card fields the form does not show, carried through so a dropped card is checked and added as written. */
  maker: string; selection: VehicleCard["selection"];
}

export const STEP_INDEX: Record<CardStep, number> = { car: 0, sources: 1, figures: 2 };
export const TYRE_RE = /^\s*(\d{3})\s*\/\s*(\d{2})\s*Z?R\s*(\d{2})\s*$/i;
const USES_CHEMISTRY: Powertrain[] = ["BEV", "HEV"];
const USES_DRIVETRAIN: Powertrain[] = ["PETROL", "DIESEL", "CNG"];

const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

/** "1,450" or " 1450 " -> 1450; empty or not a number -> null. Indian digit grouping is accepted. */
export function toNum(s: string): number | null {
  const t = s.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function figureKeys(tpl: VehicleCardTemplate, pt: Powertrain): string[] {
  return tpl.figures.filter((f) => f.for.includes(pt)).map((f) => f.key);
}

export function figureDef(tpl: VehicleCardTemplate, key: string) {
  return tpl.figures.find((f) => f.key === key);
}

export function unitsFor(tpl: VehicleCardTemplate, key: string, pt: Powertrain): string[] {
  return figureDef(tpl, key)?.units[pt] ?? [];
}

const blankFigure = (unit: string, source: string): DraftFigure => ({ value: "", unit, source, where: "", low: "", high: "", cycle: "", label: "" });

function draftFigure(f: Partial<VehicleCard["figures"][string]> | undefined, unit: string): DraftFigure {
  return { value: str(f?.value), unit: f?.unit || unit, source: str(f?.source), where: str(f?.where), low: str(f?.low), high: str(f?.high),
    cycle: str(f?.cycle), label: str(f?.label) };
}

/** A card (from the template, a file or an export) as form state. */
export function draftFromCard(card: VehicleCard, tpl: VehicleCardTemplate): Draft {
  const pt = card.powertrain;
  const figures: Record<string, DraftFigure> = {};
  for (const key of figureKeys(tpl, pt)) figures[key] = draftFigure(card.figures?.[key], unitsFor(tpl, key, pt)[0] ?? "");
  if (figures.claimed && !figures.claimed.cycle) figures.claimed.cycle = tpl.default_cycle[pt] ?? "";
  return {
    powertrain: pt, brand: str(card.brand), model: str(card.model), variant: str(card.variant), segment: str(card.segment),
    chemistry: str(card.chemistry) || (tpl.chemistries[pt]?.[0] ?? ""), drivetrain: card.drivetrain === "suv" ? "suv" : "standard",
    tyre_size: str(card.tyre_size),
    sources: (card.sources ?? []).map((s, i) => ({ ref: s.ref || `S${i + 1}`, existing: str(s.existing), title: str(s.title), publisher: str(s.publisher),
      year: str(s.year), url: str(s.url), kind: (s.kind || "") as CardSourceKind | "" })),
    figures,
    real_world: (card.real_world ?? []).map((r) => draftFigure(r, tpl.real_world_units[pt]?.[0] ?? "")),
    maker: str(card.maker), selection: card.selection ? { ...card.selection } : null,
  };
}

export function blankDraft(tpl: VehicleCardTemplate, pt: Powertrain = "BEV"): Draft {
  return draftFromCard(tpl.blank_cards[pt], tpl);
}

/** The card the API checks. Figures that do not apply to the powertrain are left out; empty numbers are sent as null so
 * the API can say what is missing. */
export function cardFromDraft(d: Draft, tpl: VehicleCardTemplate): VehicleCard {
  const pt = d.powertrain;
  const fig = (f: DraftFigure, withRange = false) => {
    const out: VehicleCard["figures"][string] = { value: toNum(f.value), unit: f.unit, source: f.source, where: f.where.trim() };
    if (withRange && (f.low.trim() || f.high.trim())) { out.low = toNum(f.low); out.high = toNum(f.high); }
    if (f.cycle.trim()) out.cycle = f.cycle.trim();
    if (f.label.trim()) out.label = f.label.trim();
    return out;
  };
  const figures: VehicleCard["figures"] = {};
  for (const key of figureKeys(tpl, pt)) if (d.figures[key]) figures[key] = fig(d.figures[key], key === "kerb_kg");
  const card: VehicleCard = {
    card_version: tpl.card_version, powertrain: pt, brand: d.brand.trim(), model: d.model.trim(), variant: d.variant.trim(), segment: d.segment.trim(),
    tyre_size: d.tyre_size.trim(),
    sources: d.sources.map((s) => (s.existing
      ? { ref: s.ref, existing: s.existing }
      : { ref: s.ref, title: s.title.trim(), publisher: s.publisher.trim(), year: toNum(s.year), url: s.url.trim(), kind: s.kind })),
    figures,
    real_world: d.real_world.map((r) => fig(r)),
  };
  if (USES_CHEMISTRY.includes(pt)) card.chemistry = d.chemistry;
  if (USES_DRIVETRAIN.includes(pt)) card.drivetrain = d.drivetrain;
  if (d.maker.trim()) card.maker = d.maker.trim();
  if (d.selection) card.selection = d.selection;
  return card;
}

/** Change powertrain, keeping everything that still applies: names, sources, tyres, and figures whose unit still fits. */
export function switchPowertrain(d: Draft, tpl: VehicleCardTemplate, pt: Powertrain): Draft {
  if (d.powertrain === pt) return d;
  const first = d.sources[0]?.ref ?? "";
  const figures: Record<string, DraftFigure> = {};
  for (const key of figureKeys(tpl, pt)) {
    const units = unitsFor(tpl, key, pt);
    const old = d.figures[key];
    figures[key] = old && units.includes(old.unit) ? old : blankFigure(units[0] ?? "", first);
  }
  if (figures.claimed && (!figures.claimed.cycle || figures.claimed.cycle === tpl.default_cycle[d.powertrain])) figures.claimed.cycle = tpl.default_cycle[pt] ?? "";
  const rwUnits = tpl.real_world_units[pt] ?? [];
  const chems = tpl.chemistries[pt] ?? [];
  return { ...d, powertrain: pt, figures, real_world: d.real_world.filter((r) => rwUnits.includes(r.unit)),
    chemistry: chems.includes(d.chemistry) ? d.chemistry : (chems[0] ?? "") };
}

/** First free source label: S1, S2, ... */
export function nextRef(sources: { ref: string }[]): string {
  const used = new Set(sources.map((s) => s.ref));
  let n = 1;
  while (used.has(`S${n}`)) n++;
  return `S${n}`;
}

export function addSource(d: Draft, existing = ""): Draft {
  const src: DraftSource = { ref: nextRef(d.sources), existing, title: "", publisher: "", year: existing ? "" : String(new Date().getFullYear()), url: "", kind: existing ? "" : "manufacturer" };
  return { ...d, sources: [...d.sources, src] };
}

/** Remove a source; figures that cited it lose their source so the form asks for a new one. A sales figure from a dropped
 * card has no field in the form, so it keeps only its label. */
export function removeSource(d: Draft, ref: string): Draft {
  const clear = (f: DraftFigure) => (f.source === ref ? { ...f, source: "" } : f);
  const selection = d.selection?.source === ref ? { label: d.selection.label } : d.selection;
  return { ...d, sources: d.sources.filter((s) => s.ref !== ref),
    figures: Object.fromEntries(Object.entries(d.figures).map(([k, f]) => [k, clear(f)])), real_world: d.real_world.map(clear), selection };
}

export function addRealWorld(d: Draft, tpl: VehicleCardTemplate): Draft {
  if (d.real_world.length >= tpl.max_real_world) return d;
  const src = d.sources.find((s) => s.kind === "road_test")?.ref ?? d.sources[0]?.ref ?? "";
  return { ...d, real_world: [...d.real_world, blankFigure(tpl.real_world_units[d.powertrain]?.[0] ?? "", src)] };
}

/** What is plainly missing, per step, before asking the API: the API checks ranges, units and duplicates. Same shape
 * and field names as the API's errors so both show in the same place. */
export function problems(d: Draft, tpl: VehicleCardTemplate): CardError[] {
  const out: CardError[] = [];
  const push = (step: CardStep, field: string, message: string) => out.push({ step, field, message });
  if (!d.brand.trim()) push("car", "brand", "Enter the brand, for example Tata.");
  if (!d.model.trim()) push("car", "model", "Enter the model, for example Punch EV.");
  if (!d.sources.length) push("sources", "sources", "Add at least one source: the page, brochure or test the figures come from.");
  d.sources.forEach((s, i) => {
    if (s.existing) return;
    const miss = [
      s.title.trim().length < 3 && "a title",
      s.publisher.trim().length < 2 && "who published it",
      !(toNum(s.year) !== null && Number.isInteger(toNum(s.year)) && toNum(s.year)! >= 1990 && toNum(s.year)! <= 2100) && "the year",
      !s.kind && "what kind of document it is",
    ].filter(Boolean) as string[];
    if (miss.length) push("sources", `sources[${i}]`, `Source ${s.ref}: add ${listText(miss)}.`);
    else if (s.url.trim() && !/^https?:\/\/\S+$/.test(s.url.trim())) push("sources", `sources[${i}].url`, `Source ${s.ref}: the link must start with http:// or https://.`);
  });
  const refs = new Set(d.sources.map((s) => s.ref));
  const checkFigure = (f: DraftFigure, field: string, label: string) => {
    const miss = [
      toNum(f.value) === null && "enter it as a number",
      !refs.has(f.source) && "pick its source",
      f.where.trim().length < 2 && "say where in the source it appears",
    ].filter(Boolean) as string[];
    if (miss.length) push("figures", field, `${label}: ${miss.join("; ")}.`);
  };
  for (const key of figureKeys(tpl, d.powertrain)) checkFigure(d.figures[key] ?? blankFigure("", ""), `figures.${key}`, figureDef(tpl, key)?.label ?? key);
  d.real_world.forEach((r, i) => checkFigure(r, `real_world[${i}]`, `Real-world figure ${i + 1}`));
  const k = d.figures.kerb_kg;
  if (k && (k.low.trim() || k.high.trim()) && (toNum(k.low) === null || toNum(k.high) === null)) {
    push("figures", "figures.kerb_kg.low", "Kerb weight range: give both ends, or leave both empty.");
  }
  if (USES_CHEMISTRY.includes(d.powertrain) && !(tpl.chemistries[d.powertrain] ?? []).includes(d.chemistry)) {
    push("figures", "chemistry", `Battery chemistry: choose ${(tpl.chemistries[d.powertrain] ?? []).join(" or ")}.`);
  }
  if (!TYRE_RE.test(d.tyre_size)) push("figures", "tyre_size", "Tyre size: write it as on the spec sheet, for example 215/60 R16.");
  return out;
}

export function stepErrors(errors: CardError[], step: CardStep): CardError[] {
  return errors.filter((e) => e.step === step);
}

/** The message for one field (the first, if several). Sub-fields (".url", ".low") count for their parent row too. */
export function fieldError(errors: CardError[], field: string): string | undefined {
  return (errors.find((e) => e.field === field) ?? errors.find((e) => e.field.startsWith(`${field}.`)))?.message;
}

/** "a", "a and b", "a, b and c". */
export function listText(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Plausible range shown under a value, in the unit the model uses. */
export function rangeHint(tpl: VehicleCardTemplate, key: string, pt: Powertrain): string | undefined {
  const r = figureDef(tpl, key)?.range[pt];
  if (!r) return undefined;
  const unit = key === "motor_kw" ? "kW" : key === "engine" ? "litres" : (unitsFor(tpl, key, pt)[0] ?? "");
  const fmt = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  return `Plausible: ${fmt(r[0])} to ${fmt(r[1])} ${unit}`;
}

/** A dropped or chosen file -> a card, or a sentence saying what is wrong with it. */
export function parseCardFile(text: string, tpl: VehicleCardTemplate): { card: VehicleCard } | { error: string } {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { error: "This file is not JSON. Car cards are .json files like the blank card." }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { error: "This file is not a car card: it should hold one JSON object." };
  // An export from "Download car card" wraps the card with the model entry; take the card.
  const obj = (data as { card?: unknown }).card && typeof (data as { card?: unknown }).card === "object" ? (data as { card: object }).card : data;
  const pt = (obj as { powertrain?: unknown }).powertrain;
  if (!tpl.powertrains.some((p) => p.id === pt)) {
    return { error: `This card has no powertrain the comparison knows. Use one of ${listText(tpl.powertrains.map((p) => p.id))}.` };
  }
  return { card: obj as VehicleCard };
}

export function cardFileName(d: Pick<Draft, "brand" | "model" | "variant" | "powertrain">): string {
  const slug = `${d.brand} ${d.model} ${d.variant}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `car-card-${slug || d.powertrain.toLowerCase()}.json`;
}

/** Where a new car sits among the others, lowest first: "3rd lowest of 11". */
export function rankText(rank: number, of: number): string {
  if (rank === 1) return `Lowest of ${of}`;
  if (rank === of) return `Highest of ${of}`;
  const s = rank % 100 >= 11 && rank % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rank % 10] ?? "th";
  return `${rank}${s} lowest of ${of}`;
}
