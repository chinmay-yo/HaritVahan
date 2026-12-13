import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupplyChainNode, SupplyChainResponse } from "../../services/types.ts";
import { buildLayout, childRank, connected, particleCount, placeTip } from "./layout.ts";
import { fitText, textWidth, wrapText } from "./measure.ts";

function node(p: Partial<SupplyChainNode> & Pick<SupplyChainNode, "id" | "kind">): SupplyChainNode {
  return {
    label: p.id, exchange_id: p.kind === "hub" || p.kind === "gate" ? null : p.id, stage: null, status: p.kind === "hub" || p.kind === "gate" ? "HUB" : "INCLUDED",
    value: 0, throughput: 0, share: null, provenance_class: p.kind === "hub" || p.kind === "gate" ? null : "GLOBAL_PROXY", data_status: null,
    region: "IN", region_label: "India", mode: null, route: null, reason: null, source_ids: [], target: null, n_inputs: 0, ...p,
  };
}

// A small pack: eight cell inputs (four big, four small), one ghost, a sea and a road leg, pack inputs and the gate.
function fixture(): SupplyChainResponse {
  const nodes: SupplyChainNode[] = [
    node({ id: "GATE", kind: "gate", throughput: 100 }),
    node({ id: "HUB:pack", kind: "hub", target: "GATE", throughput: 100 }),
    node({ id: "R1", kind: "freight", mode: "road", target: "HUB:pack", value: 1, throughput: 81, route: "Chennai port → pack plant" }),
    node({ id: "S1", kind: "freight", mode: "sea", target: "R1", value: 1, throughput: 80, route: "China → Chennai" }),
    node({ id: "HUB:cell", kind: "hub", target: "S1", throughput: 79, region: "CN", region_label: "China" }),
    node({ id: "E1", kind: "energy", target: "HUB:cell", value: 30, throughput: 30 }),
    ...[20, 12, 8, 4, 2, 1.5, 1, 0.5].map((v, i) => node({ id: `M${i}`, kind: "material", target: "HUB:cell", value: v, throughput: v })),
    node({ id: "X1", kind: "material", target: "HUB:cell", status: "EXCLUDED", value: null, throughput: 0 }),
    node({ id: "P1", kind: "material", target: "HUB:pack", value: 12, throughput: 12 }),
    node({ id: "P2", kind: "component", target: "HUB:pack", value: 7, throughput: 7 }),
    node({ id: "U1", kind: "energy", target: "HUB:pack", status: "UNRESOLVED", value: null, throughput: 0 }),
  ];
  const edges = nodes.filter((n) => n.target).map((n) => ({ source: n.id, target: n.target!, value: n.throughput, kind: "material" as const, ghost: n.value === null }));
  return {
    study_id: "ST", version_id: "SV", scenario_id: "SC", scenario_name: "Test", unit: "kg CO2e per FU", functional_unit: { description: "1 kWh" },
    synthetic: false, product_system_type: "BATTERY_PACK", cell_origin: "CN", total: 100, gate_throughput: 100, reconciles: true, method_note: "",
    nodes, edges, inactive: [],
  } as SupplyChainResponse;
}

test("columns run from the inputs to the factory gate, which sits alone in the last column", () => {
  const l = buildLayout(fixture(), { width: 1400 });
  const gate = l.byId.GATE;
  assert.equal(gate.col, l.columns - 1);
  assert.equal(l.nodes.filter((n) => n.col === l.columns - 1).length, 1);
  // Every link points one or more columns to the right.
  for (const k of l.links) assert.ok(l.byId[k.source].col < l.byId[k.target].col, `${k.source} → ${k.target}`);
});

test("small inputs fold into one group, which expands on request", () => {
  const folded = buildLayout(fixture(), { width: 1400 });
  const group = folded.nodes.find((n) => n.synthetic === "group");
  assert.ok(group, "a group node exists");
  assert.ok(group!.members.length >= 2);
  assert.equal(group!.node.throughput, group!.members.reduce((a, id) => a + fixture().nodes.find((n) => n.id === id)!.throughput, 0));
  const open = buildLayout(fixture(), { width: 1400, expanded: new Set(["HUB:cell"]) });
  assert.equal(open.nodes.some((n) => n.synthetic === "group" && n.parent === "HUB:cell"), false);
  assert.ok(open.byId.M7, "the smallest input is drawn on its own once expanded");
});

test("link widths follow the carried value and ghosts carry none", () => {
  const l = buildLayout(fixture(), { width: 1400 });
  const main = l.links.find((k) => k.source === "HUB:pack")!;
  const small = l.links.find((k) => k.source === "P2")!;
  assert.ok(main.width > small.width);
  const ghost = l.links.find((k) => k.source === "U1")!;
  assert.equal(ghost.ghost, true);
  assert.equal(particleCount(ghost, 100), 0);
  assert.ok(particleCount(main, 100) >= 1 && particleCount(main, 100) <= 4);
});

test("nodes in one column share its width and never overlap vertically", () => {
  const l = buildLayout(fixture(), { width: 1400 });
  const byCol = new Map<number, typeof l.nodes>();
  for (const n of l.nodes) byCol.set(n.col, [...(byCol.get(n.col) ?? []), n]);
  for (const [col, ns] of byCol) {
    if (col === l.columns - 1) continue;
    assert.equal(new Set(ns.map((n) => n.w)).size, 1, `column ${col} widths`);
    const sorted = [...ns].sort((a, b) => a.y - b.y);
    for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i].y - sorted[i - 1].y >= sorted[i].h, `column ${col} overlap`);
  }
});

test("narrow canvases shrink nodes down to a floor, then scroll", () => {
  const wide = buildLayout(fixture(), { width: 1800 });
  const narrow = buildLayout(fixture(), { width: 900 });
  const tiny = buildLayout(fixture(), { width: 300 });
  assert.ok(narrow.byId.M0.w < wide.byId.M0.w);
  assert.ok(tiny.byId.M0.w >= wide.byId.M0.w * 0.69, "never below the shrink floor");
  assert.ok(tiny.width > 300, "the canvas grows past the container instead");
  assert.equal(narrow.byId.GATE.w, wide.byId.GATE.w, "the gate keeps its size");
});

test("highlighting a node lights its whole path to the gate and its inputs", () => {
  const l = buildLayout(fixture(), { width: 1400 });
  const lit = connected(l, "S1");
  for (const id of ["S1", "R1", "HUB:pack", "GATE", "HUB:cell", "E1"]) assert.ok(lit.has(id), id);
  assert.equal(lit.has("P1"), false);
});

test("product chains come first, ghosts last", () => {
  const f = fixture();
  const by = (id: string) => f.nodes.find((n) => n.id === id)!;
  assert.ok(childRank(by("R1"), true) < childRank(by("E1"), false));
  assert.ok(childRank(by("E1"), false) < childRank(by("P1"), false));
  assert.ok(childRank(by("P1"), false) < childRank(by("U1"), false));
  assert.ok(childRank(by("U1"), false) < childRank(by("X1"), false));
});

test("labels fit by width, with an ellipsis only when cut", () => {
  const font = "600 12px sans-serif";
  assert.equal(fitText("Cell housing", 500, font), "Cell housing");
  const cut = fitText("Graphite anode active material", 60, font);
  assert.ok(cut.endsWith("…") && textWidth(cut, font) <= 60);
  const lines = wrapText("Graphite anode active material", 130, font, 2);
  assert.equal(lines.length, 2);
  assert.equal(lines.join(" ").replace("…", ""), "Graphite anode active material");
  assert.equal(wrapText("Short", 130, font, 2).length, 1);
});

test("hover cards avoid covering other nodes and stay inside the canvas", () => {
  const l = buildLayout(fixture(), { width: 1400 });
  for (const n of l.nodes) {
    const t = placeTip(l, n.id, 280, 120);
    assert.ok(t.left >= 4 && t.left + 280 <= Math.max(l.width - 4, 284), `${n.id} x`);
    assert.ok(t.top >= 4, `${n.id} y`);
  }
  // The cell hub has open space beside or below it, so its card covers no node.
  const t = placeTip(l, "HUB:cell", 280, 120);
  const covered = l.nodes.filter((o) => o.id !== "HUB:cell" && t.left < o.x + o.w / 2 && t.left + 280 > o.x - o.w / 2 && t.top < o.y + o.h / 2 && t.top + 120 > o.y - o.h / 2);
  assert.deepEqual(covered.map((o) => o.id), []);
});
