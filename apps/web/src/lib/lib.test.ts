import assert from "node:assert/strict";
import { test } from "node:test";
import { fmtNum, fmtPct, fmtSig, fmtSigned, humanise, shortHash, stageLabel } from "./format.ts";
import { normaliseShares, PROV_ORDER, provMeta } from "./provenance.ts";
import { clamp, linear, niceDomain, niceStep } from "./scale.ts";

test("number formatting", () => {
  assert.equal(fmtNum(90.1109, 1), "90.1");
  assert.equal(fmtNum(null), "—");
  assert.equal(fmtPct(0.1234), "12.3%");
  assert.equal(fmtSigned(-1.5, 1), "−1.5");
  assert.equal(fmtSigned(2, 0), "+2");
  assert.equal(fmtSig(0.00123456, 3), "0.00123");
  assert.equal(fmtSig(0, 3), "0");
  assert.equal(humanise("CELL_COMPONENT_MANUFACTURE"), "Cell component manufacture");
  assert.equal(stageLabel("INBOUND_LOGISTICS"), "Inbound logistics");
  assert.equal(shortHash("abcdef0123456789", 6), "abcdef");
});

test("scales and ticks", () => {
  const s = linear([0, 100], [0, 200]);
  assert.equal(s(50), 100);
  assert.deepEqual(s.ticks(5), [0, 20, 40, 60, 80, 100]);
  assert.deepEqual(niceDomain(3.2, 97.4, 5), [0, 100]);
  assert.equal(niceStep(10, 5), 2);
  assert.equal(clamp(5, 0, 3), 3);
  const d = niceDomain(5, 5);
  assert.ok(d[0] < 5 && d[1] > 5);
});

test("provenance vocabulary pairs colour with a code and texture", () => {
  for (const k of PROV_ORDER) {
    const m = provMeta(k)!;
    assert.ok(m.code && m.texture && m.dye);
  }
  assert.equal(provMeta("NOPE"), null);
  const n = normaliseShares([{ key: "a", share: 2 }, { key: "b", share: 2 }]);
  assert.equal(n[0].share, 0.5);
});
