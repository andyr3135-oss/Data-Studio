import { exampleBudget } from "../../apps/frontend/src/contracts.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { reportDocument } from "../../apps/frontend/src/reportDocument.ts";
import {
  render,
  OperationsReport,
  OperationsSummary,
  OperationsDetails,
} from "./reportComponents.mjs";
import {
  compareMonths,
  periodSummary,
} from "../../apps/frontend/src/monthly.ts";

const ko = (a, b) => a;
const en = (a, b) => b;
const sample = (month, p95, peak) => ({
  month,
  regular: true,
  step: 3600,
  fullMonth: false,
  version: "3",
  start: month + "-01 00:00:00",
  end: month + "-02 23:00:00",
  rx: {
    p95,
    peak,
    n: 48,
    above: p95 > 400 ? 18 : 0,
    excluded: 0,
    unit: "Mbps",
    peakAt: month + "-01 10:00:00",
    repeatedHours: p95 > 400 ? [9, 10] : [],
  },
});
const names = ['<script>alert("demo")</script>', "B", "C"];
const rows = compareMonths(
  [
    {
      name: names[0],
      limit: 500,
      months: [sample("2026-01", 295, 330), sample("2026-02", 435, 470)],
    },
    { name: "B", limit: 500, months: [sample("2026-01", 270, 400)] },
    { name: "C", limit: 500, months: [sample("2026-02", 490, 510)] },
  ],
  80,
);
const quote = { budget: exampleBudget(), growth: "" };
function report(t, selection = rows, offers = new Map()) {
  const props = {
    t,
    rows: selection,
    names,
    engine: "Python",
    target: 80,
    example: true,
    offers,
  };

  const summary = render(OperationsSummary, props);
  return {
    preview: render(OperationsReport, props),
    executive: reportDocument(t, "Summary", summary, true),
    detailed: reportDocument(
      t,
      "Operations",
      render(OperationsDetails, props),
      false,
    ),
  };
}
test("period counts separate missing months, suspect data, peaks and upgrade reviews", () => {
  const [a, b, c] = periodSummary(rows, names);
  assert.equal(a.upgrades, 1);
  assert.equal(a.partial, 2);
  assert.equal(a.highest.use, 87);
  assert.equal(b.peaks, 1);
  assert.equal(b.observed, 1);
  assert.equal(b.count, 2);
  assert.equal(c.check, 1);
  assert.equal(c.upgrades, 0);
  assert.equal(c.highest, undefined);
});
test("monthly counts, executive decisions and engineering reports agree at decimal boundaries", () => {
  const row = (p95, peak) => ({
    name: "B",
    limit: 102,
    months: [sample("2026-01", p95, peak)],
  });
  const atTarget = compareMonths([row(81.6, 81.6)], 80);
  const peakOnly = compareMonths([row(60, 81.59999999999998)], 80);
  assert.equal(periodSummary(atTarget, ["B"])[0].upgrades, 1);
  assert.equal(periodSummary(peakOnly, ["B"])[0].peaks, 1);
  for (const t of [ko, en]) {
    const at = report(t, atTarget);
    assert.ok(
      at.executive.includes(
        t("목표 사용률 도달", "Utilization target reached"),
      ),
    );
    assert.ok(at.detailed.includes(t("증설 검토", "Review upgrade")));
    assert.ok(at.detailed.includes("102 Mbps"));
    const peak = report(t, peakOnly);
    assert.ok(
      peak.executive.includes(
        t("혼잡 시간대 영향 확인", "Check peak impact first"),
      ),
    );
    assert.ok(peak.detailed.includes(t("피크 점검", "Check peaks")));
  }
});
test("both report types distinguish observations that round to the target", () => {
  for (const [p95, label] of [
    [81.599999, "&lt;80%"],
    [81.6, "80%"],
    [81.600001, "&gt;80%"],
  ]) {
    const data = compareMonths(
      [{ name: "B", limit: 102, months: [sample("2026-01", p95, p95)] }],
      80,
    );
    for (const t of [ko, en]) {
      const { executive, detailed } = report(t, data);
      assert.ok(executive.includes("(P95) " + label));
      assert.ok(detailed.includes("P95 " + label));
    }
  }
});
test("two languages, escaped names, limited observations and no unrequested quotes", () => {
  for (const t of [ko, en]) {
    const { preview, executive, detailed } = report(t);
    assert.ok(preview.includes(t("보고서 만들기", "Create report")));
    assert.ok(
      executive.includes(t("기준 월 자료 없음", "No data this month") + " · B"),
    );
    assert.ok(executive.includes(t("월 전체 관측 미확인", "Incomplete month")));
    assert.ok(executive.includes("544 Mbps"));
    assert.ok(detailed.includes("+47.4576%"));
    assert.ok(!executive.includes("+47.4576%"));
    assert.doesNotMatch(executive, /2026-01|<table>|Entered quote|입력 견적/);
    assert.match(detailed, /2026-01-01 10:00:00/);
    assert.match(detailed, /09:00, 10:00/);
    assert.match(detailed, /18 \/ 48/);
    assert.ok(
      detailed.includes(t("최대치가 계약 용량 초과", "Peak exceeds capacity")),
    );
    for (const html of [executive, detailed]) {
      assert.match(html, /default-src 'none'/);
      assert.match(html, /&lt;script&gt;/);
      assert.doesNotMatch(
        html,
        /<script|<input|undefined|NaN|Infinity|https?:/i,
      );
    }
  }
});
test("selected month isolates observations, preserves directional baseline and quotes by name", () => {
  const offers = new Map([[names[0], quote]]);
  const feb = report(
    en,
    rows.filter((x) => x.month === "2026-02"),
    offers,
  );
  assert.doesNotMatch(feb.detailed, /2026-01/);
  assert.match(feb.detailed, /\+47.4576%/);
  assert.match(feb.executive, /43.5%/);
  assert.match(feb.executive, /\+1,086,000/);
  assert.match(feb.executive, /Provisional/);
  assert.doesNotMatch(feb.detailed, /1,086,000|Net benefit|Upfront/);
  const jan = report(
    ko,
    rows.filter((x) => x.month === "2026-01"),
    offers,
  );
  assert.doesNotMatch(jan.detailed, /2026-02|47.4576/);
  assert.match(jan.executive, /29.5%/);
});
test("order deadlines, overlong lead time, unverified data, and escaping in monthly reports", () => {
  const budget = exampleBudget();
  budget.vendors[2].name = "<script>X</script>";
  budget.vendors[2].lead = "120";
  const offers = new Map([
    [names[0], { budget, growth: "25" }],
    ["C", quote],
  ]);
  const jan = report(
    ko,
    rows.filter((x) => x.month === "2026-01"),
    offers,
  );
  assert.match(jan.executive, /기한 초과/);
  assert.match(jan.executive, /개통 지연 예상/);
  assert.match(jan.executive, /&lt;script&gt;X/);
  assert.doesNotMatch(jan.executive, /<script/);
  const feb = report(ko, rows, offers);
  assert.match(feb.executive, /승인 보류/);
  assert.equal(feb.executive.match(/class="bestQuote"/g).length, 1);
});
