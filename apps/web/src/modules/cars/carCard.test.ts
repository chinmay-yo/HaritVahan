import assert from "node:assert/strict";
import { test } from "node:test";
import type { VehicleCardTemplate } from "../../services/types";
import FIXTURE from "./cardTemplate.fixture.json" with { type: "json" };
import {
  addRealWorld, addSource, blankDraft, cardFileName, cardFromDraft, draftFromCard, fieldError, listText, nextRef, parseCardFile, problems,
  rangeHint, rankText, removeSource, stepErrors, switchPowertrain, toNum,
} from "./carCard.ts";
import type { Draft } from "./carCard.ts";

// The API's template (lca_core.vehicles.drafts.template()); tests/unit/test_vehicle_cards.py keeps this copy current.
const TPL = FIXTURE as unknown as VehicleCardTemplate;

function filled(): Draft {
  let d = blankDraft(TPL, "BEV");
  d = { ...d, brand: "Testmake", model: "Volt One", variant: "40 kWh", tyre_size: "215/60 R16" };
  d.sources = [{ ...d.sources[0], title: "Specifications page", publisher: "Testmake India", year: "2026", kind: "manufacturer" }];
  const set = (k: string, value: string, where = "Specifications table") => { d.figures[k] = { ...d.figures[k], value, where }; };
  set("kerb_kg", "1,450"); set("battery_kwh", "40"); set("motor_kw", "110"); set("claimed", "420", "Range");
  return d;
}

test("numbers are read the way people type them", () => {
  assert.equal(toNum("1,450"), 1450);
  assert.equal(toNum(" 6.5 "), 6.5);
  assert.equal(toNum(""), null);
  assert.equal(toNum("about 40"), null);
});

test("a blank draft asks only for the figures of its powertrain", () => {
  assert.deepEqual(Object.keys(blankDraft(TPL, "BEV").figures), ["kerb_kg", "battery_kwh", "motor_kw", "claimed"]);
  assert.deepEqual(Object.keys(blankDraft(TPL, "PETROL").figures), ["kerb_kg", "engine", "claimed"]);
  assert.deepEqual(Object.keys(blankDraft(TPL, "HEV").figures), ["kerb_kg", "battery_kwh", "motor_kw", "engine", "claimed"]);
  assert.equal(blankDraft(TPL, "CNG").figures.claimed.unit, "km/kg");
  assert.equal(blankDraft(TPL, "BEV").figures.claimed.cycle, "MIDC (ARAI)");
});

test("a filled draft becomes the card the API checks, and back", () => {
  const card = cardFromDraft(filled(), TPL);
  assert.equal(card.figures.kerb_kg.value, 1450);
  assert.equal(card.figures.kerb_kg.low, undefined);  // no range typed, none sent
  assert.equal(card.chemistry, "LFP");
  assert.equal(card.drivetrain, undefined);
  assert.deepEqual(card.sources[0], { ref: "S1", title: "Specifications page", publisher: "Testmake India", year: 2026, url: "", kind: "manufacturer" });
  const back = draftFromCard(card, TPL);
  assert.equal(back.figures.kerb_kg.value, "1450");
  assert.deepEqual(cardFromDraft(back, TPL), card);
  assert.deepEqual(problems(filled(), TPL), []);
});

test("a dropped card keeps the fields the form does not show: maker and sales figure", () => {
  const selection = { label: "No. 1 EV in October 2026", value: 5060, unit: "units", source: "S1", where: "Sales table" };
  const card = { ...cardFromDraft(filled(), TPL), maker: "Testmake India", selection };
  const parsed = parseCardFile(JSON.stringify(card), TPL);
  assert.ok("card" in parsed);
  const sent = cardFromDraft(draftFromCard(parsed.card, TPL), TPL);
  assert.equal(sent.maker, "Testmake India");
  assert.deepEqual(sent.selection, selection);
  // removing the source the sales figure cites keeps only its label, which needs no source
  assert.deepEqual(cardFromDraft(removeSource(draftFromCard(card, TPL), "S1"), TPL).selection, { label: selection.label });
  // a blank card sends neither
  const blank = cardFromDraft(blankDraft(TPL, "BEV"), TPL);
  assert.equal(blank.maker, undefined);
  assert.equal(blank.selection, undefined);
});

test("switching powertrain keeps what still applies", () => {
  const d = switchPowertrain(filled(), TPL, "HEV");
  assert.equal(d.brand, "Testmake");
  assert.equal(d.figures.kerb_kg.value, "1,450");
  assert.equal(d.figures.engine.value, "");
  assert.equal(d.figures.claimed.value, "");  // km of range is not km/l of fuel
  assert.equal(d.figures.claimed.cycle, "ARAI");
  assert.equal(d.chemistry, "NiMH");
  const p = switchPowertrain(d, TPL, "PETROL");
  assert.equal(p.figures.battery_kwh, undefined);
  assert.equal(cardFromDraft(p, TPL).drivetrain, "standard");
  assert.equal(cardFromDraft(p, TPL).chemistry, undefined);
});

test("sources get free labels, and removing one clears the figures that cited it", () => {
  assert.equal(nextRef([{ ref: "S1" }, { ref: "S3" }]), "S2");
  let d = addSource(filled());
  assert.equal(d.sources[1].ref, "S2");
  d = addSource(d, "SRC-AUTOCAR-HYBRID-TESTS");
  assert.deepEqual(cardFromDraft(d, TPL).sources[2], { ref: "S3", existing: "SRC-AUTOCAR-HYBRID-TESTS" });
  d = removeSource(d, "S1");
  assert.equal(d.figures.kerb_kg.source, "");
  assert.ok(problems(d, TPL).some((e) => e.field === "figures.kerb_kg" && /pick its source/.test(e.message)));
});

test("missing things are named in plain words, by step and field", () => {
  const d = { ...blankDraft(TPL, "DIESEL"), tyre_size: "big" };
  d.sources[0].title = "";
  const errs = problems(d, TPL);
  assert.deepEqual(stepErrors(errs, "car").map((e) => e.field), ["brand", "model"]);
  assert.equal(fieldError(errs, "sources[0]"), "Source S1: add a title and who published it.");
  assert.match(fieldError(errs, "figures.engine")!, /^Engine size: enter it as a number; say where/);
  assert.match(fieldError(errs, "tyre_size")!, /215\/60 R16/);
  const ranged = filled();
  ranged.figures.kerb_kg.low = "1400";
  assert.equal(fieldError(problems(ranged, TPL), "figures.kerb_kg"), "Kerb weight range: give both ends, or leave both empty.");
});

test("real-world figures are capped and default to the road test", () => {
  let d = addSource(filled());
  d.sources[1].kind = "road_test";
  d = addRealWorld(addRealWorld(addRealWorld(d, TPL), TPL), TPL);
  assert.equal(d.real_world.length, TPL.max_real_world);
  assert.equal(d.real_world[0].source, "S2");
  assert.equal(d.real_world[0].unit, "km/kWh");
});

test("card files are read with a clear message when they are not cards", () => {
  assert.ok("error" in parseCardFile("{nope", TPL));
  assert.ok("error" in parseCardFile("[]", TPL));
  assert.match((parseCardFile('{"powertrain": "STEAM"}', TPL) as { error: string }).error, /BEV, HEV, PETROL, DIESEL and CNG/);
  const card = cardFromDraft(filled(), TPL);
  assert.deepEqual(parseCardFile(JSON.stringify(card), TPL), { card });
  assert.deepEqual(parseCardFile(JSON.stringify({ vehicle_id: "x", card }), TPL), { card });  // an export
  assert.equal(cardFileName(filled()), "car-card-testmake-volt-one-40-kwh.json");
});

test("small words read naturally", () => {
  assert.equal(listText(["a"]), "a");
  assert.equal(listText(["a", "b", "c"]), "a, b and c");
  assert.deepEqual([1, 2, 3, 4, 11, 12, 22].map((r) => rankText(r, 30)),
    ["Lowest of 30", "2nd lowest of 30", "3rd lowest of 30", "4th lowest of 30", "11th lowest of 30", "12th lowest of 30", "22nd lowest of 30"]);
  assert.equal(rankText(11, 11), "Highest of 11");
  assert.equal(rangeHint(TPL, "kerb_kg", "BEV"), "Plausible: 500 to 4,000 kg");
  assert.equal(rangeHint(TPL, "engine", "PETROL"), "Plausible: 0.6 to 6 litres");
});
