import test from "node:test";
import assert from "node:assert/strict";
import {
  findingTitle,
  pyScript,
  rScript,
  reportHTML,
  solutionText,
  transcript,
} from "../../apps/frontend/src/diagnosis.ts";
const t = (ko) => ko;
const en = (_ko, e) => e;
const cols = ['매출"); system("rm', "<b>지역</b>", "주문일"];
const d = {
  rev: 3,
  engine: "Python",
  rows: 120,
  health: { score: 78, deductions: [{ code: "format", points: 10.7 }] },
  environment: [],
  runs: [
    { method: "summary", engine: "Python", version: "3.12", n: 120, excluded: 1, columns: [0],
      metrics: { min: 1, q1: 2, median: 3, mean: 3, q3: 4, max: 9, sd: 1, p95: 8, low: 2.8, high: 3.2 }, points: [["1", 4]] },
    { method: "anova", engine: "Python", version: "3.12", n: 119, excluded: 1, columns: [0, 1],
      metrics: { f: 9.1, p: 0.00001, eta: 0.13, df: 2, df2: 116 }, points: [["A", 3]], counts: [["A", 40]] },
    { method: "trend", engine: "Data Studio", columns: [0, 2], change: 0.45,
      early: { start: "2026-01-01", end: "2026-02-28", n: 60, mean: 10 },
      late: { start: "2026-03-01", end: "2026-04-30", n: 60, mean: 14.5 } },
  ],
  findings: [
    { code: "groups", severity: "info", area: "groups", columns: [0, 1],
      evidence: { f: 9.1, p: 0.00001, eta: 0.13, groups: 3, minN: 39, maxN: 41 }, solution: "compareGroups", signal: "dxGroups" },
    { code: "trend", severity: "warning", area: "trend", columns: [0, 2],
      evidence: { change: -0.2, early: 10, late: 8, earlyStart: "a", earlyEnd: "b", lateStart: "c", lateEnd: "d" }, solution: "watchTrend", signal: "dxTrendDown" },
  ],
  plan: [{ phase: "analyze", code: "compareGroups", columns: [0, 1], from: "groups" }],
  thresholds: {},
};

test("column names are string literals in reproduction scripts", () => {
  for (const s of [rScript(d, cols, "data.csv", t), pyScript(d, cols, "data.csv", en)]) {
    assert.ok(s.includes(JSON.stringify(cols[0])));
    assert.ok(!s.includes('df[["매출"); system'), "name must not break out of the literal");
  }
  assert.match(rScript(d, cols, "data.csv", t), /aov\(num\(df\[\[/);
  assert.match(pyScript(d, cols, "data.csv", en), /f_oneway/);
});

test("report escapes names and model text", () => {
  const html = reportHTML(d, cols, "<script>x</script>", t, { meaning: "<img src=x>", next: "다음", signal: "dxGroups" }, "ko");
  assert.ok(!html.includes("<script>x"));
  assert.ok(!html.includes("<b>지역</b>"));
  assert.ok(!html.includes("<img src=x>"));
  assert.ok(html.includes("&lt;b&gt;지역&lt;/b&gt;"));
  assert.ok(html.includes("78"));
});

test("titles, direction and transcript use server figures", () => {
  assert.equal(findingTitle(d.findings[1], cols, en).includes("down 20%"), true);
  assert.ok(solutionText("compareGroups", cols, d.plan[0], t).includes("Welch"));
  const log = transcript(d, cols, en);
  assert.equal(log.length, 3);
  assert.ok(log[1].lines[0].includes("< 0.0001"));
  assert.ok(log[2].lines.some((l) => l.includes("45%")));
});
