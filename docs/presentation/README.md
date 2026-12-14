# Grand finale deck

`HaritVahan_Grand_Finale.pptx` is the 20-slide deck for the grand finale (16–18 Dec 2026). It opens in PowerPoint, Keynote,
Google Slides and LibreOffice. Speaker notes are on every slide.

| Section | Slides |
|---|---|
| Why it matters | 1 title, 2 problem (figures from the Round 1 abstract) |
| What we built | 3 overview, 4 headline result |
| Method | 5 scope and boundary, 6 provenance, 7 traceability, 8 electricity model, 9 scenarios, 10 uncertainty |
| Evidence | 11 validation and benchmark, 12 supply-chain network and study wizard, 13 ten popular cars cradle to grave (ADR-0014), 14 drill-down and exports |
| Engineering | 15 architecture, 16 testing, deployment and release |
| Honesty and next steps | 17 limitations, 18 roadmap, 19 Round 2 criteria, 20 close |

## Where the numbers come from

Every result figure in the deck is read from `deck_data.json`, which `export_deck_data.py` exports from a running API. The deck
therefore shows exactly what the workbench shows for the seeded case study (baseline 88.5 kg CO₂e per kWh of pack, Made in India 115.9; Monte Carlo
10,000 runs, seed 20261216) and for the Cars section (`/vehicles/compare` on each electricity setting over 1,50,000 km). Problem-statement figures on slide 2 come from the Round 1 abstract and its sources.

## Rebuilding

```bash
# 1. Start the API on a fresh database (seeded on first start)
HV_DB_PATH=/tmp/hv-deck.sqlite3 python -m uvicorn services.api.app:app --port 8000 &

# 2. Export the figures (starts the three Monte Carlo runs if they do not exist yet)
python docs/presentation/export_deck_data.py http://127.0.0.1:8000/api/v1

# 3. Build the deck (needs pptxgenjs 4, which brings jszip)
npm install --no-save pptxgenjs@4.0.1
node docs/presentation/build_deck.cjs
```

`build_deck.cjs` writes the deck with pptxgenjs, then writes the HaritVahan colour theme into the package, because pptxgenjs
cannot write theme colours itself. Fonts are Cambria (headings) and Calibri (body), which ship with Microsoft Office; other
apps substitute metric-compatible fonts.
