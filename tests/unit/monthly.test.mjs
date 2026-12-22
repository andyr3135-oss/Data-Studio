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
function comparison(limit, target, p95, peak = p95) {
  const months = [month("2026-01", rate(p95, peak))];
  return compareMonths([{ name: "A", limit, months }], target)[0];
}
test("exact target percentages and whole Mbps survive decimal arithmetic and CSV export", () => {
  for (const [limit, target, p95] of [
    [102, 80, 81.6],
    [102, 70, 71.4],
    [156, 82.5, 128.7],
    [1000, 80, 799.9999999999999],
    [1000, 80, 800.0000000000001],
  ]) {
    const row = comparison(limit, target, p95);
    assert.equal(row.atTarget, true);
    assert.equal(row.decision, "upgrade");
    assert.equal(row.required, limit);
    assert.equal(row.use, target);
    assert.equal(
      comparisonCSV([[row.use, row.required]]),
      `\ufeff"${target}","${limit}"`,
    );
  }
});
test("real differences on either side of the target remain measurable", () => {
  const below = comparison(102, 80, 81.599999);
  assert.equal(below.atTarget, false);
  assert.ok(below.use < 80);
  assert.equal(below.decision, "hold");
  assert.equal(comparison(102, 80, 70, 81.6).decision, "peaks");
  const above = comparison(102, 80, 81.600001);
  assert.ok(above.use > 80);
  assert.equal(above.required, 103);
  assert.equal(above.decision, "upgrade");
  const suspect = comparison(102, 80, 81.6, 103);
  assert.equal(suspect.atTarget, true);
  assert.equal(suspect.decision, "check");
  assert.throws(() => comparison(102, 0, 81.6), /settings/);
});
test("quote fields, escape spreadsheet formulas, preserve signed numbers", () => {
  assert.equal(
    comparisonCSV([["=1+2", 'a,"b', -5, null]]),
    '\ufeff"\'=1+2","a,""b","-5",""',
  );
});
