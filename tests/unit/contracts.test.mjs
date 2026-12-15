import test from "node:test";
import assert from "node:assert/strict";
import { compare, preset, terms } from "../../apps/frontend/src/contracts.ts";

test("Three office profiles across four terms, including dynamic plus static", () => {
  const expected = {
    branch: [
      [30800, 44000],
      [33000, 46200],
      [35200, 50600],
      [37400, 56100],
    ],
    office: [
      [44000, 49500],
      [46200, 53900],
      [50600, 58300],
      [56100, 62700],
    ],
    static: [
      [93500, 110000],
      [97900, 119900],
      [106700, 129800],
      [117700, 139700],
    ],
  };
  for (const [key, pairs] of Object.entries(expected))
    terms.forEach((term, i) => {
      const q = preset(key, term);
      assert.deepEqual([Number(q.monthly), Number(q.next)], pairs[i]);
      const diff = pairs[i][1] - pairs[i][0];
      assert.equal(compare(q, term).term, term ? diff * term : null);
    });
});
test("One-time fees, savings and direction-specific utilization", () => {
  const q = { ...preset("office", 36), once: "33000" };
  assert.deepEqual(compare(q, 36, 400), {
    currentUse: 80,
    candidateUse: 40,
    delta: 5500,
    year: 99000,
    term: 231000,
  });
  assert.equal(compare({ ...q, next: "42000" }, 36).term, -39000);
  assert.equal(compare(q, 0).term, null);
});
test("Missing fees stay unknown, zero is explicit and invalid values are rejected", () => {
  const q = preset("branch", 12);
  assert.equal(compare({ ...q, next: "" }, 12).year, null);
  assert.equal(compare({ ...q, once: "" }, 12).term, null);
  assert.equal(compare({ ...q, monthly: "0", next: "0" }, 12).year, 0);
  for (const change of [
    { to: "0" },
    { from: "" },
    { once: "-1" },
    { monthly: "1.5" },
    { next: "=2+2" },
    { next: "1000000001" },
  ]) {
    assert.equal(compare({ ...q, ...change }, 12), null);
  }
});
