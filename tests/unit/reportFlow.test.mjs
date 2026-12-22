import { exampleBudget } from "../../apps/frontend/src/contracts.ts";
import test from "node:test";
import assert from "node:assert/strict";
import {
  render,
  Analysis,
  ReviewBody,
  ReportPreview,
} from "./reportComponents.mjs";
import {
  initialAssumptions,
  reviewCapacity,
} from "../../apps/frontend/src/capacityReview.ts";
import { reportDocument } from "../../apps/frontend/src/reportDocument.ts";
const ko = (ko, en) => ko;
const en = (ko, en) => en;
const spec = {
  method: "capacity",
  engine: "Python",
  x: 0,
  y: 1,
  limit: 500,
  target: 80,
  time: -1,
  unit: "Mbps",
  mu: 0,
};
const record = {
  id: 34,
  revision: 7,
  result: {
    spec,
    engine: spec.engine,
    version: "3",
    n: 48,
    excluded: 0,
    issues: [],
    counts: [],
    variables: ["RX"],
    points: [],
    metrics: { p95: 435, peak: 470, aboveTarget: 18 },
  },
};
const w = {
  head: 7,
  cols: ["RX"],
  trafficPatterns: true,
  quality: { columns: [{ kind: "number", bad: 0, missing: 0 }], count: 48 },
};
const base = { w, focus: 0, analyzing: false, reporting: true, record };
test("report action follows an analysis, above the graph, with a financial preview and run number", () => {
  for (const t of [ko, en]) {
    const before = render(Analysis, { ...base, t, record: null });
    assert.doesNotMatch(before, /reportButton|reportDialog/);
    const output = render(Analysis, { ...base, t });
    assert.ok(output.includes(t("보고서 만들기", "Create report")));
    assert.ok(
      output.indexOf("reportButton") < output.indexOf('class="explain"'),
    );
    const dialog = output.match(/<dialog[\s\S]*?<\/dialog>/)[0];
    assert.ok(dialog.includes(t("인쇄 · PDF", "Print · PDF")));
    assert.ok(dialog.includes(t("PDF로 저장", "Save as PDF")));
    assert.doesNotMatch(dialog, /modelAnswer|resultReadout/);
    assert.ok(dialog.includes(t("HTML 저장", "Save HTML")));
    assert.match(dialog, /#34/);
    assert.match(dialog, /class="investment"/);
    assert.ok(dialog.includes(t("견적 미입력", "No quotes yet")));
    assert.doesNotMatch(dialog, /2,208,000|6\. /);
    assert.ok(dialog.includes("544 Mbps"));
    assert.doesNotMatch(dialog, /6\. /);
    assert.match(
      render(Analysis, { ...base, t, analyzing: true }),
      /class="primary reportButton"[^>]*disabled/,
    );
  }
});
test("summary and detail HTML use only the selected body and the same assumptions", () => {
  const r = reviewCapacity(record.result, {
    ...initialAssumptions,
    growth: "15",
    backup: "200",
  });
  for (const t of [ko, en]) {
    for (const executive of [true, false]) {
      const body = render(ReviewBody, {
        t,
        r,
        record,
        executive,
        budget: exampleBudget(),
      });
      const html = reportDocument(t, "Report", body, executive);
      assert.match(html, /@page\s*\{\s*size:\s*210mm 297mm;/);
      assert.doesNotMatch(body, /<\/small><strong>/);
      if (executive) {
        assert.match(html, /1,086,000/);
        assert.ok(html.includes(t("예상 순편익", "Expected net benefit")));
        assert.doesNotMatch(html, /235|장애 상황별|Operational alternatives/);
      } else {
        assert.match(html, /235/);
        assert.doesNotMatch(html, /1,086,000|순편익|Net benefit|Upfront/);
      }
      assert.match(html, /626 Mbps/);
      assert.equal(html.match(/<section\b/g).length, executive ? 1 : 7);
      assert.equal(
        html.includes(t("운영 개선 대안", "Operational alternatives")),
        !executive,
      );
      assert.doesNotMatch(html, /<button|<input|<script|NaN|undefined/);
    }
  }
});
test("statistics use the recorded revision, not raw rows or new settings", () => {
  const stats = {
    ...record,
    result: {
      ...record.result,
      spec: { ...spec, method: "summary" },
      metrics: { mean: 5, median: 4, min: 1, max: 10 },
      variables: ["<script>demo</script>"],
      points: [["raw example", 1]],
    },
  };
  const html = render(Analysis, {
    ...base,
    record: stats,
    t: ko,
    w: { ...w, head: 8 },
  });
  const dialog = html.match(/<dialog[\s\S]*?<\/dialog>/)[0];
  assert.match(dialog, /이전 데이터 버전/);
  assert.match(dialog, /평균은 5/);
  assert.match(dialog, /v7 · #34/);
  assert.match(dialog, /&lt;script&gt;demo/);
  assert.doesNotMatch(dialog, /raw example|<script|엔지니어 상세/);
});
test("invalid preview disables export while keeping the error in reach", () => {
  const html = render(ReportPreview, {
    t: en,
    title: "Report",
    filename: "report.html",
    error: "Check input",
    children: "sample",
  });
  assert.match(html, /role="alert">Check input/);
  assert.match(html, /<button type="button" class="primary" disabled/);
  assert.match(
    html,
    /<button type="button" disabled="">[^]*?Print · PDF<\/button>/,
  );
});
