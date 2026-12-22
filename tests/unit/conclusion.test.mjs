import test from "node:test";
import assert from "node:assert/strict";
import { readout, itemText, actionText, headline, guessPolarity, additive, josa, readoutHTML } from "../../apps/frontend/src/readout.ts";
import { esc } from "../../apps/frontend/src/diagnosis.ts";
const t = (ko) => ko;
const summary = (i, mean, sd, min = 0) => ({ method: "summary", engine: "R", columns: [i], metrics: { mean, sd, min, q1: mean - sd, q3: mean + sd } });
const base = (runs, extra = {}) => ({ rev: 1, engine: "R", rows: 120, health: { score: 95, deductions: [] }, environment: [], runs, findings: [], plan: [], thresholds: {}, network: [], ...extra });
const trend = (i, change) => ({ method: "trend", engine: "Data Studio", columns: [i, 2], change, early: { start: "2026-01-01", end: "2026-03-31", n: 60, mean: 100 }, late: { start: "2026-04-01", end: "2026-06-30", n: 60, mean: 100 * (1 + change) } });
const anova = (i, p, groups) => ({ method: "anova", engine: "R", columns: [i, 1], metrics: { p }, points: groups.map(([g, m]) => [g, m]), counts: groups.map(([g, , n]) => [g, n]) });

test("direction comes from the column meaning and can be flipped", () => {
  assert.equal(guessPolarity("매출", false), "up");
  assert.equal(guessPolarity("불량률", false), "down");
  assert.equal(guessPolarity("처리 시간", false), "down");
  assert.equal(guessPolarity("수신 (Mbps)", true), "none");
  const cols = ["매출", "지역", "날짜"];
  const d = base([summary(0, 100, 20), trend(0, 0.3)]);
  assert.equal(readout(d, cols, {}).items[0].kind, "strength");
  assert.equal(readout(d, cols, { 0: "down" }).items[0].kind, "weakness");
  assert.equal(readout(d, cols, { 0: "none" }).items[0].kind, "note");
  assert.equal(readout(base([summary(0, 100, 20), trend(0, 0.05)]), cols, {}).items.length, 0, "small shifts are not claimed");
});

test("group gaps only when not chance, sums only for amounts, concentration risk", () => {
  const cols = ["매출", "지역", "날짜"];
  const groups = [["서울", 300, 10], ["부산", 50, 10], ["대구", 40, 10]];
  const flat = readout(base([summary(0, 130, 120), anova(0, 0.4, groups)]), cols, {});
  assert.deepEqual(flat.items.filter((i) => i.kind !== "risk").map((i) => i.code), ["groupSame"]);
  const r = readout(base([summary(0, 130, 120), anova(0, 0.001, groups)]), cols, {});
  const worst = r.items.find((i) => i.code === "groupWorst");
  assert.equal(worst.values.group, "대구");
  assert.ok(Math.abs(worst.values.gain - (130 - 40) * 10) < 1e-9);
  const risk = r.items.find((i) => i.code === "concentration");
  assert.ok(risk.values.share > 0.76 && risk.values.share < 0.78);
  assert.ok(r.items.find((i) => i.code === "volatile"), "sd near the mean is a swing risk");
  assert.ok(!additive("불량률", 0) && additive("매출", 0) && !additive("손익", -5));
  const rate = readout(base([summary(0, 0.2, 0.05), anova(0, 0.001, [["A", 0.3, 5], ["B", 0.1, 5]])]), ["불량률", "라인", "날짜"], {});
  assert.equal(rate.items.find((i) => i.code === "groupBest").values.group, "B", "lower is better for defects");
  assert.equal(rate.items.find((i) => i.code === "groupWorst").values.gain, undefined);
});

test("relations need a strong engine result and are never called causes", () => {
  const cols = ["방문자", "매출", "날짜"];
  const runs = [summary(0, 160, 30), summary(1, 485, 100),
    { method: "correlation", engine: "R", columns: [0, 1], metrics: { r: 0.93, p: 1e-40 } },
    { method: "regression", engine: "R", columns: [0, 1], metrics: { slope: 3, r2: 0.86 } }];
  const r = readout(base(runs), cols, {});
  const lever = r.items.find((i) => i.code === "lever");
  assert.equal(lever.kind, "opportunity");
  assert.ok(Math.abs(lever.values.delta - 48) < 1e-9);
  assert.match(itemText(lever, cols, t).body, /원인이라는 뜻은 아닙니다/);
  const plan = actionText(r.actions.find((a) => a.code === "testLever"), cols, t);
  assert.match(plan.target, /176/);
  runs[2].metrics.r = 0.5;
  assert.ok(!readout(base(runs), cols, {}).items.some((i) => i.code === "lever"));
});

test("plain Korean particles, plan order and escaped report", () => {
  assert.equal(josa("‘매출’이(가) ‘방문자’이(가) ‘비용’을(를) ‘A’와(과)"), "‘매출’이 ‘방문자’가 ‘비용’을 ‘A’와");
  const cols = ["<b>매출</b>", "지역", "날짜"];
  const d = base([summary(0, 100, 20), trend(0, -0.3), anova(0, 0.001, [["<img src=x>", 150, 10], ["B", 50, 10]])], { health: { score: 60, deductions: [] } });
  const r = readout(d, cols, {});
  assert.deepEqual([...new Set(r.actions.map((a) => a.horizon))], ["week", "month", "quarter", "routine"]);
  assert.ok(r.items.some((i) => i.code === "dataTrust"));
  assert.match(headline(r, cols, t), /다만/);
  const html = readoutHTML(r, cols, t, esc, "매출: 높을수록 좋음");
  assert.ok(!html.includes("<img") && !html.includes("<b>매출") && html.includes("&lt;img src=x&gt;"));
});

test("cost gaps are cuts, not gains", () => {
  const r = readout(base([summary(0, 100, 20), anova(0, 0.001, [["A", 150, 10], ["B", 50, 10]])]), ["비용", "부서", "날짜"], {});
  const worst = r.items.find((i) => i.code === "groupWorst");
  assert.equal(worst.values.group, "A");
  assert.equal(worst.values.cut, 500);
  assert.match(itemText(worst, ["비용", "부서", "날짜"], t).body, /줄어듭니다/);
});

test("executive report has the standard sections and escapes every user string", async () => {
  const { executiveReport } = await import("../../apps/frontend/src/report.ts");
  const cols = ["매출", "<i>지역</i>", "주문일"];
  const d = base([summary(0, 485, 60, 250), trend(0, 0.2), anova(0, 0.001, [["서울", 535, 40], ["<b>대전</b>", 441, 40], ["부산", 480, 40]])]);
  const r = readout(d, cols, {});
  const html = executiveReport({ d, r, cols, project: "<script>x</script>", projectId: 3, t, lang: "ko", brief: { meaning: "<u>뜻</u>", next: "다음", signal: "bzGap" }, polarity: {}, created: new Date("2026-12-22T09:00:00") });
  for (const part of ["핵심 요약", "주요 지표", "강점·약점·기회·위험 분석", "실행 로드맵", "데이터 신뢰도", "분석 방법과 용어", "계산 기록", "R 재현 스크립트"]) assert.ok(html.includes(part), part);
  assert.ok(!/<script>|<b>대전|<i>지역|<u>뜻/.test(html));
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;") && html.includes("DS-3-V1-20261222"));
  assert.equal((html.match(/<svg /g) ?? []).length, 2);
  assert.ok(html.includes("▲ 20%") && html.includes(">담당<") && html.includes(">기한<"));
});
