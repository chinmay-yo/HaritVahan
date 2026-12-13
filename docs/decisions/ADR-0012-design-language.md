# ADR-0012: "Dyed data" design language

**Status:** accepted

**Context.** agents.md §7 asks for an original, information-dense workbench (not a Bloomberg clone), with provenance distinguishable without colour alone and a single token layer.

**Decision.** Ink-on-paper chrome (lab-paper background, graphite-green ink, slab-serif display type) where the only saturated colours are provenance "dyes": indigo for Indian Primary (solid), haldi for Indian Adapted (hatched), slate for Global Proxy (dotted) and rani pink for Synthetic (cross-hatched), always paired with a text code (IP/IA/GP/SYN). Status labels are inspection stamps with a glyph, a border style and a word. A Night theme mirrors every role. Contrast is tested (text ≥ 4.5:1, chart marks ≥ 3:1).

**Consequences.** Provenance reads at a glance in every bar, chip and legend; the design system lives in `apps/web/src/styles/tokens.css` and `apps/web/src/components`.
