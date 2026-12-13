# ADR-0006: React + TypeScript with esbuild, local React types, SVG charts

**Status:** accepted

**Context.** agents.md suggests React + TypeScript with ECharts or Plotly. Offline, React 19, TypeScript 6 and esbuild were available; Vite, chart libraries, Tailwind and `@types/react` were not.

**Decision.** Bundle with esbuild (`apps/web/build.mjs`: hashed assets, CSS modules, bundled fonts). Declare the subset of React's API we use in `src/types/shims.d.ts` so the application code stays strictly typed. Build charts as small SVG/CSS primitives (`components/charts`) that receive computed values and render textures for provenance. Pin exact versions and commit a lockfile derived from a known-good lock (`scripts/make_web_lockfile.py`) so `npm ci` reproduces the toolchain anywhere.

**Consequences.** A 420 KiB JavaScript bundle with no third-party chart code, charts that meet the "texture, not colour alone" rule exactly, and full control of accessibility. Replacing the type shim with `@types/react` later requires no code changes.
