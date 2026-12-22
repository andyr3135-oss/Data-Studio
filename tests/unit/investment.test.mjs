import test from "node:test";
import assert from "node:assert/strict";
import {
  compareBudget,
  emptyBudget,
  exampleBudget,
  validBudget,
} from "../../apps/frontend/src/contracts.ts";
import {
  capacityPlan,
  monthOffset,
} from "../../apps/frontend/src/capacityReview.ts";
const demand = {
  limit: 1000,
  recommended: 1253,
  targetMonth: 0,
  limited: false,
};
const quote = (budget, plan = demand) => compareBudget(budget, plan);
test("qualifying vendors are ordered by total, excluding an insufficient cheap circuit", () => {
  const { best, gap, quotes, baseline } = quote(exampleBudget());
  assert.equal(best.name, "B");
  assert.equal(best.total, 2208000);
  assert.equal(baseline, 1320000);
  assert.equal(best.delta, 27000);
  assert.equal(best.year, 564000);
  assert.equal(best.extra, 888000);
  assert.equal(best.net, 552000);
  assert.equal(best.payback, 8);
  assert.equal(best.breakEven, 37000);
  assert.equal(gap, 38000);
  assert.deepEqual(quote(exampleBudget()).expedite, {
    name: "A",
    months: 1,
    premium: 38000,
  });
  assert.equal(quotes[2].issue, "short");
  assert.equal(quotes[2].net, null);
});
test("absent inputs are unknown, including one-time fees and avoided loss", () => {
  assert.equal(quote(emptyBudget()).quotes.length, 0);
  const b = exampleBudget();
  b.benefit = "";
  b.vendors[1].once = "";
  assert.equal(quote(b).quotes[1].issue, "incomplete");
  assert.equal(quote(b).best.name, "A");
  assert.equal(quote(b).best.net, null);
  assert.equal(quote(b).best.breakEven, 38584);
  b.vendors[1].once = "0";
  assert.equal(quote(b).best.name, "B");
  assert.equal(quote(b).best.year, 324000);
  b.monthly = "";
  const { best } = quote(b);
  assert.equal(best.total, 1968000);
  assert.equal(best.extra, null);
  assert.equal(best.breakEven, null);
});
test("zero benefit, net losses, a fee reduction and an exact tie", () => {
  const b = { ...exampleBudget(), term: 0, benefit: "0" };
  let { best, months } = quote(b);
  assert.equal(months, 12);
  assert.equal(best.name, "A");
  assert.equal(best.net, -518000);
  assert.equal(best.payback, null);
  b.vendors[1].once = "194000";
  assert.equal(quote(b).gap, 0);
  b.monthly = "99000";
  assert.equal(quote(b).best.breakEven, 0);
  assert.equal(quote(b).best.net, 10000);
  assert.equal(quote(b).best.payback, 11);
});
test("exclude suspect data and alternatives that do not increase current capacity", () => {
  const b = exampleBudget();
  assert.equal(quote(b, { ...demand, limited: true }).best, undefined);
  assert.equal(quote(b, { ...demand, recommended: 3000 }).best, undefined);
  assert.equal(
    quote(b, { ...demand, recommended: 900 }).quotes[2].issue,
    "notUpgrade",
  );
});
test("calendar month of order uses observed month and each vendor's lead time", () => {
  const b = exampleBudget();
  const p = { ...capacityPlan(640, 700, 1000, 80, 25, 12), limited: false };
  assert.equal(p.targetMonth, 12);
  assert.equal(monthOffset("2026-02-12 14:00", p.targetMonth), "2027-02");
  assert.equal(monthOffset("2026-02", quote(b, p).best.orderMonth), "2026-12");
  assert.equal(quote(b, p).quotes[0].orderMonth, 11);
  assert.equal(quote(b).best.orderMonth, 0);
  assert.equal(quote(b, { ...p, targetMonth: Infinity }).best.orderMonth, null);
  assert.equal(quote(b, { ...p, targetMonth: null }).best.orderMonth, null);
  b.vendors[1].lead = "";
  assert.equal(quote(b, p).best.orderMonth, null);
  b.vendors[1].lead = "0";
  assert.equal(quote(b, p).best.orderMonth, 12);
  assert.equal(monthOffset(undefined, 12), null);
});
test("reject invalid or ambiguous quotes", () => {
  for (const patch of [
    { name: "   " },
    { name: " b " },
    { once: "-1" },
    { next: "" },
    { to: "0" },
    { lead: "1.5" },
    { lead: "121" },
    { next: "1e3" },
  ]) {
    const b = exampleBudget();
    Object.assign(b.vendors[0], patch);
    assert.equal(validBudget(b), false);
    assert.equal(quote(b), null);
  }
  for (const bad of [{ term: 5 }, { monthly: "-1" }, { benefit: "1000000001" }])
    assert.equal(quote({ ...exampleBudget(), ...bad }), null);
});
test("only known lead times support a faster alternative, and the shortest known lead breaks a price tie", () => {
  const b = exampleBudget();
  b.vendors[0].lead = "";
  assert.equal(quote(b).expedite, undefined);
  b.vendors[0].next = "82000";
  b.vendors[0].once = "240000";
  assert.equal(quote(b).gap, 0);
  assert.equal(quote(b).best.name, "B");
  b.vendors[0].lead = "0";
  assert.equal(quote(b).best.name, "A");
  assert.equal(quote(b).expedite, undefined);
});
