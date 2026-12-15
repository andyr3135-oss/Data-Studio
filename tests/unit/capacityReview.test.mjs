import test from "node:test";
import assert from "node:assert/strict";
import {
  initialAssumptions,
  reviewCapacity,
} from "../../apps/frontend/src/capacityReview.ts";

const source = {
  spec: { limit: 1000, target: 80 },
  metrics: { p95: 600, peak: 700, aboveTarget: 0 },
  n: 500,
  excluded: 0,
  issues: [],
};
function review(overrides = {}, inputs = {}) {
  return reviewCapacity(
    { ...source, ...overrides },
    { ...initialAssumptions, ...inputs },
  );
}
test("Single direction, no automatic growth or backup, no guessed outage capacity", () => {
  const r = review();
  assert.equal(r.status, "hold");
  assert.equal(r.projected, null);
  assert.equal(r.recommended, 750);
  assert.equal(r.targetMonth, null);
  assert.equal(r.fullMonth, null);
  assert.equal(r.scenarios[1].safe, null);
  assert.equal(r.scenarios[2].spare, null);
  assert.equal(r.scenarios[3].peakSpare, -700);
});
test("Assess P95 and peak independently by direction and isolate recurring hours", () => {
  const d = (key, p95, peak) => ({
    key,
    metrics: { p95, peak },
    n: 336,
    excluded: 0,
    hourly: [
      { hour: 2, aboveDays: 1 },
      { hour: 15, aboveDays: 2 },
    ],
  });
  const traffic = {
    directions: [d("rx", 400, 998), d("tx", 871, 910)],
    timeStatus: "regular",
  };
  const r = review({ traffic });
  assert.equal(r.p95, 871);
  assert.equal(r.peak, 998);
  assert.equal(r.status, "upgrade");
  assert.equal(r.targetMonth, 0);
  assert.equal(r.need, 1088.75);
  assert.equal(r.recommended, 1089);
  assert.deepEqual(r.streams[0].hours, [15]);
});
test("Brief peaks, exact target, line rate, and zero baseline", () => {
  const run = (p95, peak) =>
    review({ metrics: { p95, peak } }, { growth: "10" });
  assert.equal(run(500, 966.4).status, "peaks");
  assert.equal(run(500, 966.4).recommended, 967);
  assert.equal(run(800, 820).targetMonth, 0);
  assert.equal(run(1000, 1000).fullMonth, 0);
  assert.equal(run(0, 0).targetMonth, null);
  assert.equal(run(0, 0).recommended, 0);
  assert.equal(run(800, 1001).status, "verify");
});
test("Effective annual growth and first whole month through 120 months", () => {
  const a = { metrics: { p95: 640, peak: 700 } };
  const r = review(a, { growth: "25" });
  assert.equal(r.projected, 800);
  assert.equal(r.status, "plan");
  assert.equal(r.targetMonth, 12);
  assert.equal(r.fullMonth, 24);
  assert.equal(r.recommended, 1000);
  assert.equal(review(a, { growth: "25", months: "11" }).status, "hold");
  assert.equal(review(a, { growth: "0" }).fullMonth, null);
  assert.equal(review(a, { growth: "0.5" }).fullMonth, Infinity);
  assert.equal(
    review({ metrics: { p95: 700, peak: 710 } }, { growth: "12" }).recommended,
    980,
  );
});
test("Active/standby, partial capacity, no backup and precise shortfall", () => {
  const r = review({}, { backup: "650", degraded: "300" });
  assert.deepEqual(r.scenarios[0], {
    capacity: 1000,
    safe: 800,
    spare: 400,
    peakSpare: 300,
  });
  assert.deepEqual(r.scenarios[1], {
    capacity: 650,
    safe: 520,
    spare: 50,
    peakSpare: -50,
  });
  assert.equal(r.scenarios[2].spare, -300);
  assert.equal(review({}, { backup: "0" }).scenarios[1].spare, -600);
});
test("Measurement quality takes precedence over forecasts", () => {
  for (const override of [
    { n: 9 },
    { excluded: 1 },
    { issues: ["peerInvalid"] },
    { issues: ["spacing"] },
    { traffic: { timeStatus: "invalidTime", directions: [] } },
  ])
    assert.equal(review(override, { growth: "100" }).status, "verify");
});
test("Reject invalid assumptions without silently treating them as zero", () => {
  for (const input of [
    { months: "" },
    { months: "121" },
    { months: "2.5" },
    { growth: "-1" },
    { growth: "1e2" },
    { growth: "101" },
    { degraded: "-1" },
    { backup: "NaN" },
    { backup: "1000000000001" },
  ])
    assert.equal(review({}, input), null);
});
