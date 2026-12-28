import test from "node:test";
import assert from "node:assert/strict";
import { STAGES, stageOf, swimmers } from "../../apps/frontend/src/growth.ts";

test("a whale grows exactly at 1, 3, 6 and 12 distinct analyses", () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 11, 12, 500].map(stageOf), [-1, 0, 0, 1, 1, 2, 2, 3, 3]);
  STAGES.slice(1).forEach((s, i) => assert.ok(s.width > STAGES[i].width));
});

test("only analyzed projects swim, latest first, without reordering the list", () => {
  const list = [
    { id: 1, analyses: 2, analyzed: "2026-12-01 09:00:00" },
    { id: 2, analyses: 0, analyzed: null },
    { id: 3, analyses: 1, analyzed: "2026-12-03 09:00:00" },
    { id: 4, analyses: 1, analyzed: "2026-12-03 09:00:00" },
  ];
  assert.deepEqual(swimmers(list).map((p) => p.id), [4, 3, 1]);
  assert.deepEqual(list.map((p) => p.id), [1, 2, 3, 4]);
});
