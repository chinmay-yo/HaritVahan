# HaritVahan <span lang="hi">हरित वाहन</span>

**India-adjusted, auditable LCA workbench for EV battery packs and electric powertrains, with a screening comparison of popular cars.**
Team HaritVahan, Indian Institute of Information Technology Nagpur (Team ID EV-C3F43208A263). Challenge 2 "Green Auto India", EV Infra & Green Mobility AI Challenge (MHI / ICAT), Techfest 2026-27.

HaritVahan computes a cradle-to-gate GWP100 result per kWh of battery pack (or per representative powertrain), adapts it for India with versioned CEA grid factors, delivered-electricity corrections, cell-origin, Made-in-India material sourcing, chemistry, freight and recycled-content scenarios, and shows exactly how much of the number rests on **Indian Primary**, **Indian Adapted** and **Global Proxy** data. Indian data include the CCTS-notified intensities of all eight Indian aluminium smelters and five refineries, the national steel average, an Indian stainless producer's inventory, an India-specific cathode-material study and the CEA grid. Every value traces to a source with a locator; uncertainty comes from a pedigree matrix and a fixed-seed 10,000-run Monte Carlo; validation reproduces a published benchmark and explains the gap instead of tuning inputs.

> This is a blended framework, not a wholly Indian-primary database. No result is presented as verified for a specific commercial vehicle.

![Overview: headline result, Monte Carlo distribution, provenance mix and the supply-chain network](docs/screenshots/01-overview.png)

The supply chain is drawn as a connected, animated network: every exchange adds its own CO₂e, link width is what each link carries, and the factory gate reconciles to the total. Switching to domestic cells moves the cell plant to Tamil Nadu and drops the sea leg.

![Supply-chain network for the domestic-cells scenario, with the path through the cell plant highlighted](docs/screenshots/18-supply-chain-domestic.png)

## Cars: ten popular cars, cradle to grave

The Cars section compares five electric cars from five brands with the best-selling petrol, diesel and CNG cars and the two best-selling strong hybrids. It covers making the battery and every component, driving 1,50,000 km (on today's grid, a decarbonising grid or rooftop solar) and servicing. Each car is broken down component by component and gets a recyclability index out of 10 at end of life. These are screening estimates from public specifications and road tests, not verified results for these models (ADR-0014, [methodology §10](docs/methodology.md#cars)).

![Cars: lifetime emissions by phase, what cleaner electricity does, payback distance and the probability grid](docs/screenshots/22-cars-compare.png)

| Car | Powertrain | g CO₂e/km, today's grid (90% of runs) | On rooftop solar | Recyclability |
|---|---|---:|---:|---:|
| MG Windsor EV | Battery electric | 185 (176–216) | 61 | 7.8/10 |
| Tata Nexon EV | Battery electric | 196 (184–211) | 62 | 7.9/10 |
| Maruti Suzuki e Vitara | Battery electric | 225 (213–245) | 79 | 7.9/10 |
| Mahindra XEV 9e | Battery electric | 252 (230–268) | 85 | 7.9/10 |
| VinFast VF 6 | Battery electric | 253 (226–276) | 82 | 7.9/10 |
| Toyota Urban Cruiser Hyryder | Strong hybrid | 153 (145–164) | same | 7.7/10 |
| Toyota Innova Hycross | Strong hybrid | 198 (185–231) | same | 7.7/10 |
| Maruti Suzuki Swift | Petrol | 155 (144–191) | same | 7.7/10 |
| Maruti Suzuki Ertiga | CNG | 189 (178–206) | same | 7.7/10 |
| Mahindra Scorpio-N | Diesel | 334 (294–402) | same | 7.7/10 |

On today's grid the strong hybrid and the petrol hatchback come out lowest. Every electric car pays back its battery against the diesel SUV within 41,000 km, and on rooftop solar all five electric cars are lowest.

![One car as a component network, with materials and end-of-life recovery for the selected part](docs/screenshots/23-cars-inside.png)

**Adding a car.** "Add a car" walks through the car, the documents its figures come from, and the figures themselves, each with its unit and where in the source it appears. It then shows where the car lands among the others before anything is saved. The added car joins every view, marked "Added". Its sources wait for review, and the ten curated cars do not change. A car can also be added from a JSON car card, or through `POST /api/v1/vehicles` (ADR-0015, [methodology §10](docs/methodology.md#added-cars)).

![Adding a car: the check shows where it lands among the other cars, its phase split and recyclability, before it is saved](docs/screenshots/28-cars-add-check.png)

## Case study result (LFP e-2W/3W pack, assembled in India)

| Scenario | kg CO₂e per kWh pack | Indian data: inventory classes (IA) | Indian data: emission factors (IP + IA) |
|---|---:|---:|---:|
| Baseline: imported cells (China), CEA v22.0, all-India T&D | 88.5 (Monte Carlo median 90.6, P5–P95 84.2–97.9) | 4.3% | 4.3% |
| Domestic cell manufacturing (India grid) | 100.0 | 34.7% | 34.7% |
| Made in India: Indian cells, cathode material and aluminium | 115.9 | 68.0% | 68.0% (45.4% Indian Primary) |
| Domestic cells + low-carbon site supply (user assumption) | 74.2 | 15.3% | 5.2% |
| Natural graphite anode | 73.7 | 5.1% | 5.1% |
| Recycled aluminium and steel at 20% | 85.8 | 3.8% | 3.8% |

In the baseline the cells, their materials and their electricity are made in China, so 95.7% of the result honestly stays Global Proxy. The Made-in-India pathway moves the cell plant, the cathode material and the aluminium to India, and 68% of its result then rests on Indian data. It is also 31% higher, because India's grid and smelters run on coal: localisation needs clean power to pay off (ADR-0016). No exchange is Indian Primary in the inventory classes yet, because none has an Indian quantity as well as an Indian factor. Top uncertainty driver: cell production energy (Spearman ρ 0.73). One exchange (pack-assembly electricity) is unresolved and excluded, never counted as zero.

![Made in India: the cell plant, cathode material and aluminium move to India and 68% of the result rests on Indian data; the emission-factor line shows 45.4% from Indian primary sources](docs/screenshots/29-made-in-india-overview.png)

## Run it

**Container (Docker or Podman)**

```bash
docker compose up --build          # or: podman-compose up --build
# open http://localhost:8000
```

From a release archive: `docker load -i haritvahan-<version>-image.tar.gz && docker run -p 8000:8000 haritvahan:<version>` (Podman: `podman load -i … && podman run -p 8000:8000 localhost/haritvahan:<version>`).

**Local development** (Python 3.12+, Node 22)

```bash
make install        # pip install -r requirements-dev.txt; npm ci in apps/web
make run            # builds the workbench and serves http://localhost:8000
make check          # front-end tests, Python tests, Playwright journeys
```

API documentation is served at `/api/docs`; the OpenAPI document at `/api/v1/openapi.json`.

## What is inside

| Section | What you can do |
|---|---|
| Overview | Headline GWP100 with functional unit, boundary and scenario; Monte Carlo distribution; provenance mix in plain words; compact supply-chain network; largest contributions; validation tiles and source freshness; scenario outlook against the baseline |
| Studies | Five-step "New study" wizard (what to assess, name and context, starting data with a live file check, scenarios, review); open, duplicate, archive; details and scope as a new version; versions, runs and comparisons; notes and audit history |
| Inventory | Animated supply-chain network (default tab) and a dense exchange table with shared filters, units, original source values and evidence drawer; import dialog with a check before anything is stored; validated manual entry |
| Provenance | Class definitions and contribution-weighted shares with dyed share meters; proxy replacement plan; source register; pedigree matrix; factor library |
| Scenarios | Grouped controls (electricity and CEA edition, cell origin, chemistry, freight, recycled content and EOL); every change listed before saving; copy-on-write versions; templates; before/after chart on save |
| Results | Contributions by stage, exchange, material, flow category and gas; scenario and cross-study comparison with blocking rules; scenario spread; Monte Carlo; sensitivity; EOL extension |
| Validation | 17 automated checks with details and affected inputs; benchmark reproduction; plausibility corridors |
| Cars | Ten popular cars compared cradle to grave: phase bars with Monte Carlo ranges, three electricity settings, payback curves, an EV-by-other probability grid, each car as a component network, a component heat map, recyclability rings by material and component, and every input with its source |
| Methodology & Export | Boundary diagram, cut-offs, assumptions, limitations, licences, template narrative with citations; PDF, HTML, Excel, CSV, JSON and a reproducible ZIP |

Press `Ctrl K` to search studies, exchanges, sources, scenarios and benchmarks; `1`–`9` switch sections.

## Documentation

- [`product.md`](product.md): the product overview: what it does, the results, the technology, who it helps and what makes it different
- [`info.md`](info.md): every term used in the project explained, and how the solution is built, with a worked example of the headline number
- [`demo.md`](demo.md): the finale demo guide: set-up, scripts, numbers to know and likely jury questions with answers
- [`implementation.md`](implementation.md): what each feature is and how it is implemented
- [`docs/methodology.md`](docs/methodology.md): scope, calculation, India adaptation, uncertainty, validation, assumptions, limitations, and the cars comparison (§10)
- [`docs/architecture.md`](docs/architecture.md), [`docs/data-dictionary.md`](docs/data-dictionary.md), [`docs/source-register.md`](docs/source-register.md), [`docs/api-contracts/`](docs/api-contracts/)
- [`docs/decisions/`](docs/decisions/) (ADRs), [`docs/agent-work-orders/`](docs/agent-work-orders/), [`docs/verification.md`](docs/verification.md)
- [`docs/presentation/`](docs/presentation/): finale deck
- Requirements: [`agents.md`](agents.md), [`features.md`](features.md); interaction-pattern reference: [`bloomberg-terminal.md`](bloomberg-terminal.md)

## Repository layout

```text
apps/web/            React + TypeScript workbench (esbuild); components/, modules/, services/, styles/
services/api/        Starlette API, SQLite persistence, security, OpenAPI
lca_core/            domain: models, units, provenance, scenarios, engine, uncertainty, validation, import, reporting, vehicles
data/reference/      source register and reference data built from it; case studies
data/samples/        synthetic data (labelled)
packages/contracts/  JSON Schemas and examples (contract 1.0.0)
scripts/             reference-data build, golden fixtures, contracts, docs generation
tests/               unit, contract, integration, regression, security, performance, e2e
api/, vercel.json, netlify.toml, Dockerfile, docker-compose.yml, .github/workflows/
```

## Deployment

- **Vercel:** import the repository; `vercel.json` builds the workbench and serves the API from `api/index.py`. Set `HV_READ_ONLY=1` for a public demo.
- **Netlify:** `netlify.toml` builds the workbench; set `HV_API_ORIGIN` to a running API (the container or the Vercel deployment) so `/api/*` is proxied.
- **Container hosts:** any host that runs an OCI image; mount `/data` for persistence.

## Release

Pushing a tag `v*` runs `.github/workflows/release.yml`: it builds and smoke-tests the image, pushes `ghcr.io/<owner>/haritvahan:<version>`, and attaches a `docker save` archive (loadable by Docker and Podman), a source zip and checksums to the GitHub Release.

To publish a version, either create it on GitHub (Releases → Draft a new release → new tag such as `v1.0.0` on `main` → Publish) or push a tag from a clone: `git tag -a v1.0.0 -m "HaritVahan 1.0.0" && git push origin v1.0.0`. The workflow needs no secrets beyond the built-in `GITHUB_TOKEN` (it requests `contents: write` and `packages: write`). An image archive built without a base image (for environments that cannot pull from Docker Hub) can also be attached to the Release by hand; it loads and runs the same way.

## Data and licences

Source documents are cited with attribution and are not redistributed; exports include source metadata only. Fonts: Fira Sans, Bitter and a Noto Sans Devanagari subset, all under the SIL Open Font License (licence texts in `apps/web/public/fonts/`). A licence for the code has not been chosen by the team yet.

## Disclosure

Built with Claude (Anthropic), an AI assistant, for code, tests, documentation, research compilation and the finale deck. Every numeric input carries a source locator for human re-verification, and all results come from the deterministic engine. Third-party software and licences are listed in [the methodology](docs/methodology.md#9-software-and-ai-disclosure); datasets are in the [source register](docs/source-register.md).
