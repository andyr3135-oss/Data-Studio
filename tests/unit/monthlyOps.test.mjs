import test from "node:test";
import assert from "node:assert/strict";
import { actionText, change, headline, monthText } from "../../apps/frontend/src/monthlyOps.ts";

const ko = (a) => a, en = (_, b) => b;
const base = { received: 10, solved: 8, left: 2, timed: 8, ontime: 0.95, hours: 3, rated: 0, rating: null, reopened: 0, auto: 0, visited: 0 };
const month = (current = {}, more = {}) => ({ month: "2026-12", asof: "2026-12-28 10:00", goal: 0.9, min: 5, current: { ...base, ...current }, previous: base, ...more });

test("the headline judges the on-time rate only with enough tickets", () => {
  assert.match(headline(month(), ko), /95%를 목표 시간 안에 끝내 기준 90%를 지켰습니다/);
  assert.match(headline(month({ ontime: 0.5 }), ko), /기준 90%에 못 미쳤습니다/);
  assert.doesNotMatch(headline(month({ timed: 4 }), ko), /기준/);
  assert.match(headline(month({ received: 0, solved: 0 }), ko), /없습니다/);
  assert.match(headline(month(), en), /meeting the 90% mark/);
});

test("changes carry a direction and a judgement", () => {
  assert.deepEqual(change(0.95, 0.9, "rate", 1), { text: "▲ 5%p", tone: "good" });
  assert.deepEqual(change(5, 2, "count", -1), { text: "▲ 3", tone: "bad" });
  assert.deepEqual(change(5, 2, "count", 0), { text: "▲ 3", tone: "" });
  assert.deepEqual(change(2.4, 2.4, "plain", -1), { text: "0", tone: "" });
  assert.deepEqual(change(null, 1, "plain", 1), { text: "–", tone: "" });
});

test("every action has a task and evidence in both languages", () => {
  const list = [
    { code: "late", n: 2, left: 3 }, { code: "slow", name: "보안 의심", rate: 0.4, n: 5 }, { code: "backlog", n: 9, before: 4 }, { code: "rising", name: "보안 의심", n: 9, before: 3 },
    { code: "server", n: 1 }, { code: "reopened", n: 2, of: 8 }, { code: "rating", rate: 3.2, n: 6 }, { code: "guide", name: "보안 의심", n: 9, of: 12 },
  ];
  for (const t of [ko, en]) {
    const out = list.map((a) => actionText(a, month(), t));
    assert.equal(new Set(out.map((x) => x[0])).size, list.length);
    for (const s of out.flat()) assert.ok(s && !/undefined|NaN|null/.test(s), s);
  }
  assert.equal(monthText("2026-12", ko), "2026년 12월");
});
