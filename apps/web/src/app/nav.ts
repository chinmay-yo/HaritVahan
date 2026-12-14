import type { PageKey } from "./router";

export interface NavDef { key: PageKey; label: string; shortcut: string; summary: string; icon: string; group: string }

/** First-level navigation: the eight sections of agents.md §7.1 plus Cars, added at the team's request (ADR-0014), in four groups (ADR-0013). */
export const NAV: NavDef[] = [
  { key: "overview", label: "Overview", shortcut: "1", icon: "overview", group: "Study", summary: "Headline result, supply chain, uncertainty, provenance mix and validation state" },
  { key: "studies", label: "Studies", shortcut: "2", icon: "studies", group: "Study", summary: "Create, open, duplicate, archive and compare study versions" },
  { key: "inventory", label: "Inventory", shortcut: "3", icon: "inventory", group: "Data", summary: "Supply-chain network, bill of materials, process exchanges, units, sources and imports" },
  { key: "provenance", label: "Provenance", shortcut: "4", icon: "provenance", group: "Data", summary: "Source register, provenance classes, adaptation notes and pedigree" },
  { key: "scenarios", label: "Scenarios", shortcut: "5", icon: "scenarios", group: "Analysis", summary: "Electricity, cell origin, chemistry, freight and recycled content" },
  { key: "results", label: "Results", shortcut: "6", icon: "results", group: "Analysis", summary: "Contributions, scenario comparison, uncertainty and sensitivity" },
  { key: "validation", label: "Validation", shortcut: "7", icon: "validation", group: "Analysis", summary: "Benchmark reproduction, corridors, mass and unit checks" },
  { key: "cars", label: "Cars", shortcut: "9", icon: "car", group: "Analysis", summary: "Lifetime emissions of popular electric, hybrid and combustion cars, by component, with recyclability" },
  { key: "methodology", label: "Methodology & Export", shortcut: "8", icon: "methodology", group: "Report", summary: "Boundary, assumptions, limitations, citations and exports" },
];

export const NAV_GROUPS = ["Study", "Data", "Analysis", "Report"];
