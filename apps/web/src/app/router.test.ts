import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHash, parseHash } from "./router.ts";
import { csvTable } from "../lib/csv.ts";

test("hash routes round-trip page, context and drill target", () => {
  const h = buildHash("results", { study: "ST-LFP-CASE", scenario: "SC-BASELINE", tab: "compare", drill: "exchange:X13", empty: "" });
  assert.equal(h, "#/results?study=ST-LFP-CASE&scenario=SC-BASELINE&tab=compare&drill=exchange%3AX13");
  const r = parseHash(h);
  assert.equal(r.page, "results");
  assert.equal(r.query.drill, "exchange:X13");
  assert.equal(r.query.empty, undefined);
});

test("unknown pages fall back to the overview", () => {
  assert.equal(parseHash("#/nope?x=1").page, "overview");
  assert.equal(parseHash("").page, "overview");
});

test("CSV export quotes commas, quotes and newlines", () => {
  const csv = csvTable(["a", "b"], [["x,y", 'say "hi"'], [null, 2]]);
  assert.equal(csv, 'a,b\r\n"x,y","say ""hi"""\r\n,2');
});
