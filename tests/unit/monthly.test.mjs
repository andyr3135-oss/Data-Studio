import test from "node:test";
import assert from "node:assert/strict";
import {
  compareMonths,
  comparisonCSV,
} from "../../apps/frontend/src/monthly.ts";
const rate = (p95, peak) => ({ p95, peak, n: 48, excluded: 0 });
const month = (month, rx, tx) => ({ month, regular: true, step: 3600, rx, tx });
test("rank by utilization within month, separate peak and directional P95, compare year boundary", () => {
  const rows = compareMonths(
    [
      {
        name: "A",
        limit: 1000,
        months: [
          month("2026-01", rate(400, 500), rate(350, 750)),
          month("2025-12", rate(200, 300), rate(0, 0)),
        ],
      },
      { name: "B", limit: 100, months: [month("2026-01", rate(90, 91))] },
      {
        name: "C",
        limit: 500,
        months: [month("2026-01", undefined, rate(320, 350))],
      },
    ],
    80,
  );
  assert.deepEqual(
    rows.map((r) => r.name),
    ["B", "C", "A", "A"],
  );
  assert.equal(rows[2].peak, 750);
  assert.equal(rows[2].rxChange, 100);
  assert.equal(rows[2].txChange, null);
  assert.equal(rows[0].required, 113);
  assert.equal(rows[2].required, 750);
});
test("missing months, duplicates and suspect peaks", () => {
  const january = month("2026-01", rate(90, 110));
  const link = {
    name: "A",
    limit: 100,
    months: [january, month("2026-03", rate(50, 60))],
  };
  const rows = compareMonths([link], 80);
  assert.equal(rows[0].rxChange, null);
  assert.ok(rows[1].check);
  assert.throws(
    () => compareMonths([{ ...link, months: [january, january] }], 80),
    /duplicateMonth/,
  );
});
test("quote fields, escape spreadsheet formulas, preserve signed numbers", () => {
  assert.equal(
    comparisonCSV([["=1+2", 'a,"b', -5, null]]),
    '\ufeff"\'=1+2","a,""b","-5",""',
  );
});
