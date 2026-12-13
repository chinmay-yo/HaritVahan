import type { PageKey } from "./router";

export interface NavDef { key: PageKey; label: string; shortcut: string; summary: string }

/** First-level navigation is limited to these eight sections (agents.md §7.1). */
export const NAV: NavDef[] = [
  { key: "overview", label: "Overview", shortcut: "1", summary: "Headline result, boundary, uncertainty, provenance mix and validation state" },
  { key: "studies", label: "Studies", shortcut: "2", summary: "Create, open, duplicate, archive and compare study versions" },
  { key: "inventory", label: "Inventory", shortcut: "3", summary: "Bill of materials, process exchanges, units, sources and imports" },
  { key: "provenance", label: "Provenance", shortcut: "4", summary: "Source register, provenance classes, adaptation notes and pedigree" },
  { key: "scenarios", label: "Scenarios", shortcut: "5", summary: "Electricity, cell origin, chemistry, freight and recycled content" },
  { key: "results", label: "Results", shortcut: "6", summary: "Contributions, scenario comparison, uncertainty and sensitivity" },
  { key: "validation", label: "Validation", shortcut: "7", summary: "Benchmark reproduction, corridors, mass and unit checks" },
  { key: "methodology", label: "Methodology & Export", shortcut: "8", summary: "Boundary, assumptions, limitations, citations and exports" },
];
