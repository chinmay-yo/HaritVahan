import assert from "node:assert/strict";
import { test } from "node:test";
import { breakevenSentence, carSettings, lakhText, defaultComparator, findings, groupRows, pairFor, selectedCar, seqLevel } from "./carsData.ts";

const row = (id: string, group: "electric" | "hybrid" | "combustion", total: number, kerb: number) => ({
  id, group, kerb_kg: kerb, name: id.toUpperCase(), per_km: { battery: group === "electric" ? 20 : 0, vehicle: 30, use: total - 55, maintenance: 5, total },
});
const ROWS = [row("ev-a", "electric", 190, 1500), row("ev-b", "electric", 250, 2050), row("hy-a", "hybrid", 150, 1280),
  row("ice-a", "combustion", 160, 920), row("ice-b", "combustion", 330, 1885)];

test("settings come from the URL with safe defaults", () => {
  assert.deepEqual([100000, 150000, 250000].map(lakhText), ["1 lakh km", "1.5 lakh km", "2.5 lakh km"]);
  assert.deepEqual(carSettings({}), { grid: "today", lifetime: 150000 });
  assert.deepEqual(carSettings({ grid: "solar", life: "250000" }), { grid: "solar", lifetime: 250000 });
  assert.deepEqual(carSettings({ grid: "moon", life: "7" }), { grid: "today", lifetime: 150000 });
});

test("rows are grouped by family and sorted lowest first", () => {
  const g = groupRows(ROWS);
  assert.deepEqual(g.map((x) => x.group.key), ["electric", "hybrid", "combustion"]);
  assert.deepEqual(g[0].rows.map((r) => r.id), ["ev-a", "ev-b"]);
  assert.deepEqual(g[2].rows.map((r) => r.id), ["ice-a", "ice-b"]);
});

test("selection falls back to the first EV and the comparator is the closest car from the other side", () => {
  assert.equal(selectedCar(ROWS, "nope")?.id, "ev-a");
  assert.equal(selectedCar(ROWS, "ice-b")?.id, "ice-b");
  assert.equal(defaultComparator(ROWS, ROWS[0])?.id, "hy-a"); // 1,500 kg EV -> 1,280 kg hybrid
  assert.equal(defaultComparator(ROWS, ROWS[1])?.id, "ice-b"); // 2,050 kg EV -> 1,885 kg SUV
  assert.equal(defaultComparator(ROWS, ROWS[3])?.id, "ev-a"); // a combustion car is compared with an EV
  assert.equal(defaultComparator(ROWS, ROWS[0], "ice-b")?.id, "ice-b"); // an explicit choice wins
  assert.equal(defaultComparator(ROWS, ROWS[0], "ev-a")?.id, "hy-a"); // but never the car itself
});

test("break-even sentences say plainly when there is no payback", () => {
  const ev = { name: "EV A" }, other = { name: "Petrol B" };
  assert.match(breakevenSentence({ ev: "a", other: "b", p_ev_lower: 0.4, breakeven_km: 48164 }, ev, other), /after about 48,000 km/);
  assert.match(breakevenSentence({ ev: "a", other: "b", p_ev_lower: 0.4, breakeven_km: 126129 }, ev, other), /after about 1,26,000 km/);
  assert.match(breakevenSentence({ ev: "a", other: "b", p_ev_lower: 0, breakeven_km: null }, ev, other), /does not catch up/);
  assert.match(breakevenSentence({ ev: "a", other: "b", p_ev_lower: 1, breakeven_km: 0 }, ev, other), /starts lower/);
  const pairs = [{ ev: "ev-a", other: "ice-a", p_ev_lower: 0.2, breakeven_km: null }];
  assert.equal(pairFor(pairs, "ice-a", "ev-a")?.flipped, true);
  assert.equal(pairFor(pairs, "ev-a", "ice-a")?.flipped, false);
});

test("sequential levels cover 1 to 5", () => {
  assert.equal(seqLevel(0, 0, 10), 1);
  assert.equal(seqLevel(10, 0, 10), 5);
  assert.equal(seqLevel(5, 0, 10), 3);
  assert.equal(seqLevel(3, 3, 3), 3);
});

test("findings name the lowest and highest cars and stay factual", () => {
  const f = findings({ vehicles: ROWS as never, grid: { id: "today", factor_kg_per_kwh: 0.889, decline_per_year: 0.034, years: 12.5 } as never, settings: { lifetime_km: 150000 } as never });
  assert.match(f[0], /Lowest over 1,50,000 km: HY-A at 150 g\/km; highest: ICE-B at 330 g\/km/);
  assert.match(f[1], /EV-A \(190 g\/km\), is below 1 of the 3/);
  assert.ok(f.some((x) => x.includes("0.89 kg CO₂e per kWh")));
  assert.match(f[3], /Driving alone, the EV-A emits 135 g\/km .*; the HY-A emits 95 g\/km from its fuel\./);
});

test("component cells cover every production component exactly once and add up to production", async () => {
  const { COMPONENT_COLUMNS, componentCells, HEAT_EDGES_KG, binOf } = await import("./carsData.ts");
  const parts = COMPONENT_COLUMNS.flatMap((c) => [...c.parts]);
  assert.equal(new Set(parts).size, parts.length);
  const comps = ["traction_battery", "edu", "hv_kit", "body", "chassis", "wheels", "glazing", "interior", "electrical", "hvac", "fluids"]
    .map((c, i) => ({ component: c, label: c, group: "body" as const, mass_kg: 10, kg_co2e: 100 + i }));
  const cells = componentCells({ components: comps, lifetime_kg: { battery: 0, vehicle: 0, assembly: 300, production: 0, use: 0, maintenance: 0, total: 0 } });
  const sum = Object.values(cells).reduce<number>((a, v) => a + (v ?? 0), 0);
  assert.equal(sum, comps.reduce((a, c) => a + c.kg_co2e, 0) + 300);
  assert.equal(cells.fuel, null);
  assert.equal(binOf(88, HEAT_EDGES_KG), 1);
  assert.equal(binOf(400, HEAT_EDGES_KG), 3);
  assert.equal(binOf(1300, HEAT_EDGES_KG), 4);
  assert.equal(binOf(5400, HEAT_EDGES_KG), 5);
});
