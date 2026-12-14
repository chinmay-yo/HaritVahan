# ADR-0015: Adding a car in the workbench, from a checked car card

**Status:** accepted. Extends ADR-0014. The ten curated cars, their data and their results do not change.

**Context.** Under ADR-0014, adding a car was a data change. Someone had to add source records to `sources.json`, write a recipe entry in `vehicles.json`, run the tests and restart the server. That works for the team, but not for an analyst at the finale or for anyone using a deployed workbench. The team asked for a streamlined way to add a car to the comparison.

Three things had to hold:

- An added car must meet the same provenance rules as a curated one: every figure has a source, a unit and a locator, and it is classed Indian Primary, Indian Adapted or Global Proxy.
- Adding a car must not change any curated car's number, not even its Monte Carlo range.
- Reference data stays under version control and review, so the interface must not write to it.

**Decision.**

*The car card.* A car is described by a car card: a small JSON document that a form fills in or a person writes by hand. It holds three things:

- the car: powertrain, brand and model, plus an optional variant and segment;
- the documents its figures come from;
- each figure as its source gives it: value, unit, which source, and where in that source it appears.

The figures asked for depend on the powertrain.

| Figure | Electric | Strong hybrid | Petrol, diesel, CNG |
|---|---|---|---|
| Kerb weight (kg), optional range across variants | yes | yes | yes |
| Battery capacity (kWh) and chemistry | LFP or NMC | NiMH or Li-ion | — |
| Electric motor power (kW, PS or hp) | yes | yes | — |
| Engine size (cc or litres) | — | yes | yes |
| Claimed range or mileage, with its test cycle | km | km/l | km/l (CNG: km/kg) |
| Real-world figures, none to two | km/kWh, or km for a full charge | km/l | km/l (CNG: km/kg) |
| Tyre size | yes | yes | yes |
| Drivetrain | — | — | front-wheel drive or SUV driveline |

*What a card becomes.* `lca_core/vehicles/drafts.py` turns a card into the same kind of recipe entry a curated car has, plus value records (source, key, value, unit, locator) and new source records. Unit conversions are recorded as a scale on the recipe: PS to kW ×0.7355, hp to kW ×0.7457, cc to litres ×0.001.

Generic parts come from the team's assumptions register, as for the curated cars:

- tyre mass, by rim size;
- first-fill fluids, by powertrain;
- the gearbox, or an SUV driveline;
- a hybrid's power electronics, small below 70 kW of motor power and large above;
- a hybrid's battery mass, scaled by capacity from the Innova Hycross NiMH pack or the Hyryder Li-ion pack.

*Provenance.* The kind of document decides the class of the figures taken from it.

| Kind of document | Class |
|---|---|
| The maker's page or brochure for India | Indian Primary |
| An independent road or mileage test in India | Indian Primary |
| An Indian listing, review site or owner reports | Indian Adapted |
| An overseas source or a sister model | Global Proxy |

A figure may cite a source already in the register instead. Its class then comes from that record: an Indian manufacturer, press, government or corporate source is Indian Primary, any other Indian source is Indian Adapted, and anything else is Global Proxy. New sources are stored with status PENDING_APPROVAL, listing the values taken from them and where each appears.

*Real-world use and ranges.*

- **Real-world figures.** Two figures give their mean, with the two as the range. One figure is used with 10% either side. With none, the claimed figure is divided by the average claimed-to-real ratio measured on the curated cars of the same kind, and the result is flagged ASSUMPTION. For electric cars that ratio is 1.39 (range 1.13–1.59); for hybrids and combustion cars it is 1.27 (range 1.15–1.35).
- **Kerb weight.** Without a range, the bounds are 5% either side, flagged as a screening assumption. A range given in the card must stay within 15% of the figure.

*Checks before saving.* Problems come back in plain words, tagged with the step and the field they belong to:

- something missing;
- a unit the figure cannot take;
- a value outside its plausible range (for example 500–4,000 kg for kerb weight);
- a name already in the comparison;
- a body share outside 50–90% of kerb weight once the powertrain is removed (the CAR-GLIDER check).

Any of these blocks saving. Three things give a warning instead: a new source that no figure cites (it is not stored), a real-world figure better than the claimed one, and no real-world figure at all.

`POST /api/v1/vehicles/check` runs every check and returns a preview: the car's result, its rank among the others, its phase split and its recyclability. It stores nothing.

*Storage and isolation.* Added cars live in the workbench database (table `user_vehicles`), not in the reference data. The audit log records ADD_VEHICLE, ADD_SOURCE and ARCHIVE_VEHICLE. The model takes added cars as a separate layer on top of the curated list:

- The curated cars are resolved, sampled and cached exactly as before.
- An added car draws its own kerb weight and consumption from a random stream seeded by the run seed and its id.
- Shared inputs (grid, packs, materials) stay common draws, so the probability grid still pairs every electric car with every other car.

Adding or removing a car therefore never shifts a curated car's draws. The unit and API tests assert this. The "five electric cars from five brands" rule of ADR-0014 applies to the curated list only.

*Interface.* "Add a car" in the Cars header opens a four-step dialog: The car, Sources, Figures, and Check and add. The dialog's state is in the URL as `add=1`.

- **Moving between steps.** "Next" names anything missing and moves focus to it. The API's problems show beside their fields, and a "Go to" button jumps to the step that needs fixing.
- **The check step.** It shows where the car lands among the others on a dot strip, its phase split, its recyclability, its body share, and what will be stored.
- **Card files.** A card can be dropped in as a .json file, which goes straight to the check. Blank cards, draft cards and the cards of added cars can all be downloaded.
- **After adding.** Added cars are marked "Added" in the car strip. The Sources and method tab lists their pending sources and lets you remove them.

*API.*

| Endpoint | What it does |
|---|---|
| `GET /api/v1/vehicles/card-template` | What a card asks for, per powertrain, with a blank card for each |
| `POST /api/v1/vehicles/check` | Check a card and preview the car; stores nothing |
| `POST /api/v1/vehicles` | Add a car (an edit) |
| `POST /api/v1/vehicles/{id}/archive` | Remove an added car (an edit) |
| `GET /api/v1/vehicles/{id}/card` | Export an added car's card, entry, values and sources |

Edits follow the existing rules: a bearer token is needed when `HV_AUTH_TOKEN` is set, and edits are refused when `HV_READ_ONLY=1`. The new contracts are VehicleCardTemplate, VehicleCardCheck and VehicleCardExport. Car payloads gain `origin` (REGISTER or USER) and `added`.

**Consequences.**

- A car can be added in a few minutes, with every figure sourced and located. It carries the same screening statement as the curated cars.
- Added cars belong to one deployment's database, and the container starts with none. To make one permanent, promote it: its export holds the source records, values and entry to copy into `sources.json` and `vehicles.json`, where the usual review and tests apply.
- Added cars share the curated cars' limits, such as template component masses. Their sources are also unreviewed until someone approves them.
- Two alternatives were rejected. Editing `vehicles.json` from the interface was rejected because reference data stays under version control. A free-form spreadsheet import was rejected because a card is smaller, typed and can be checked field by field.
