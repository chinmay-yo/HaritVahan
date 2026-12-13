# ADR-0013: Calmer layout, guided study creation and a supply-chain network view

**Status:** accepted. Supersedes the layout and chrome parts of ADR-0012; the dye vocabulary (provenance as colour + texture + code) is unchanged.

**Context.** Review of v1 found the workbench crowded: a dark navigation slab, a two-row context bar with seven labelled facts, many bordered panels of equal weight, 12–13 px text everywhere and long key-value lists on the Overview. Creating a study meant one long form with radio groups and a wall of scenario toggles, and importing data meant inline panels inside the inventory page. Almost all feedback was text. Reviewers asked for a cleaner, better-organised interface, a streamlined way to start a study, and graphical feedback, in particular a supply chain that reads as a connected, animated network.

**Decision.**

*Design foundation.*

| Role | Paper (light) | Night (dark) |
|---|---|---|
| Page | `#F3F5F2` | `#0D111B` |
| Card | `#FFFFFF` | `#151A27` |
| Inset | `#F5F7F4` | `#111624` |
| Ink / secondary / muted | `#16201C` / `#3A4743` / `#5B6A64` | `#E6E9F2` / `#C5CAD9` / `#98A1B7` |
| Hairline / strong rule | `#E1E6E2` / `#C2CBC5` | `#252C3E` / `#3F4862` |
| Action and PASS (harit) | `#1D6A4A` on `#E2F0E7` | `#5CC497` on `#15302A` |

- Provenance dyes, status colours and their contrast rules are unchanged; the contrast test now also covers the action colour.
- Typography: Fira Sans for every word (page title 24/600, card title 15/600, body 14/400, labels 12/500). Bitter is reserved for figures (headline totals, KPI values, network values), so a number always looks like a number.
- Shape: cards are white with a 1 px hairline and a 14 px radius and no shadow; controls 8 px; pills fully rounded. Shadows only on layers that float (drawers, menus, dialogs, palette).
- Motion: the network's flow is the one continuous animation, and it has a pause control (WCAG 2.2.2) and stops under `prefers-reduced-motion`. Elsewhere only short hover and open/close transitions.

*Shell and organisation.*

- A light sidebar groups the same eight sections, in the same order as agents.md §7.1: Study (Overview, Studies), Data (Inventory, Provenance), Analysis (Scenarios, Results, Validation), Report (Methodology & Export). Each item has an icon; shortcuts 1–8 are unchanged. "New study" is a button at the top of the sidebar.
- The top bar is one row: study and scenario switchers, search, theme. Under it a quiet row of context chips keeps product system, functional unit, boundary, geography, grid edition and method/version visible on every page (agents.md §7.2).
- Pages show one focal element (the headline result or the network) and push detail into drawers, tabs and dialogs instead of more panels.

*Supply-chain network.* A new view model (`lca_core/reporting/network.py`, `GET /api/v1/studies/{id}/supply-chain`) turns the resolved inventory into an in-tree rooted at the factory gate: every included exchange is a node that adds its own contribution, process hubs (cell plant, pack plant, assembly) collect their inputs, and freight legs sit between hubs in shipping order. The width of each link is the embodied CO₂e it carries, so the gate reconciles to the core total. Excluded and unresolved exchanges are ghost nodes with no value (never zero); inactive ones are listed. The UI draws it in the Overview (compact) and as the default tab of Inventory, not as a ninth section. Hovering or focusing a node highlights everything upstream and its path to the gate; activating it opens the existing drill-down; a table view lists the same rows.

Layout rules for the network: columns run from inputs to the gate, a tidy tree keeps links from crossing, and inputs below a size threshold fold into one "n smaller inputs" node that expands on request. Nodes shrink to 70 % (78 % in the compact view) of their preferred width before the canvas scrolls; in the full view long flow names and routes wrap onto a second line, and narrow nodes drop the kind icon. Labels are fitted by measured text width. The shared Inventory filters dim the exchanges they exclude instead of removing them, so the chain stays intact. Hover cards are placed beside, below, above or left of a node, whichever covers no other node.

*Graphical feedback elsewhere.* The Overview shows the Monte Carlo histogram with the middle 90 % shaded, the median and the deterministic total; a scenario outlook as a dumbbell against the baseline; and validation as a grid of check tiles. Provenance class cards carry a share meter in the class's own dye instead of a coloured top stripe. Saving a scenario answers with a before/after dumbbell as well as the numbers. The Studies page is a study list plus one tabbed panel (details, versions and runs, notes and audit) instead of six stacked panels.

*Guided study creation.* "New study" opens a five-step dialog: what to assess (visual product-system cards), name and context, starting data (curated inventory, or a CSV/JSON file checked by a new side-effect-free `POST /api/v1/ingest/validate` before anything is created), scenarios to compare (cards grouped by lever), and review. The import inside Inventory becomes one dialog with a drop zone, the same validation preview and the append/replace choice.

**Consequences.** All pages change appearance through the token layer and shared primitives; feature modules keep their own styles. Browser tests that relied on the old form or inline import panels move to the wizard and dialog. Screenshots, the deck and the verification record are regenerated. The network adds one endpoint and one JSON Schema; it calculates nothing new, so results are unchanged.
