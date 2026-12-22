import test from "node:test";
import assert from "node:assert/strict";
import { render, TableReadout, ResultReadout } from "./reportComponents.mjs";
import {
  startingColumn,
  tableReading,
  resultReading,
} from "../../apps/frontend/src/readoutText.ts";

const ko = (a) => a;
const en = (_, b) => b;
const numeric = (name, mean = 5) => ({
  name,
  kind: "number",
  mean,
  bad: 0,
  missing: 0,
  unique: 10,
  outliers: 0,
  distribution: { min: 0, max: 10, median: 4, p95: 9.5 },
});
const workspace = (columns) => ({
  id: 1,
  head: 4,
  localAI: false,
  quality: { columns, count: 10, missing: 0, duplicates: 0 },
  cols: columns.map((c) => c.name),
});
test("show a full-table explanation on import with no language model and skip identifiers", () => {
  const w = workspace([numeric("고객 번호"), numeric("처리 시간 <img>")]);
  assert.equal(startingColumn(w), 1);
  assert.doesNotMatch(tableReading(w, 0, ko).headline, /평균/);
  const before = JSON.stringify(w);
  for (const t of [ko, en]) {
    const view = render(TableReadout, { w, t, focus: 1 });
    assert.ok(view.includes(t("데이터 한눈에 보기", "Your data at a glance")));
    assert.ok(
      view.includes(t("가운데 값은 4", "middle value when sorted is 4")),
    );
    assert.match(view, /&lt;img&gt;/);
    assert.doesNotMatch(view, /<img|undefined|NaN|modelAnswer/);
    assert.match(view, /GGUF/);
  }
  assert.equal(JSON.stringify(w), before);
});
test("quality takes priority and missing numeric values are never printed as zero", () => {
  const w = workspace([
    { ...numeric("A", null), distribution: null, unique: 0, missing: 10 },
  ]);
  w.quality.missing = 10;
  const brief = tableReading(w, 0, ko);
  assert.equal(brief.attention, true);
  assert.doesNotMatch(brief.headline, /평균/);
  assert.match(brief.evidence, /빈칸 10/);
  assert.match(render(TableReadout, { w, t: ko, focus: 0 }), /자료 점검하기/);
  w.quality.count = 0;
  assert.match(tableReading(w, 0, en).headline, /No rows/);
});
test("traffic summaries retain source units, omit an assumed capacity and tolerate older servers", () => {
  const w = workspace([numeric("RX"), numeric("TX")]);
  w.network = { rx: 0, tx: 1, rxUnit: "Gbps", txUnit: "MB/s", time: -1 };
  const brief = tableReading(w, 0, ko);
  assert.match(brief.headline, /9.5 Gbps/);
  assert.match(brief.headline, /9.5 MB\/s/);
  assert.doesNotMatch(brief.headline, /증설|혼잡|1,000/);
  assert.match(brief.next, /계약 속도/);
  w.quality.columns[0].distribution.min = -1;
  assert.equal(tableReading(w, 0, en).attention, true);
  delete w.quality.columns[0].distribution;
  assert.doesNotMatch(tableReading(w, 0, ko).headline, /9.5/);
});
const capacity = {
  spec: { method: "capacity", limit: 1000, target: 80 },
  n: 48,
  excluded: 0,
  issues: [],
  metrics: { p95: 400, peak: 500 },
};
test("read both directions, flag questionable measurements and connect repeat hours to the decision", () => {
  const d = (key, p95, peak) => ({
    key,
    n: 48,
    excluded: 0,
    metrics: { p95, peak },
    hourly: [{ hour: 15, aboveDays: 2 }],
  });
  const result = {
    ...capacity,
    traffic: {
      directions: [d("rx", 400, 500), d("tx", 840, 910)],
      timeStatus: "regular",
    },
  };
  const line = resultReading(result, ko);
  assert.match(line, /84%/);
  assert.match(line, /1,050 Mbps/);
  assert.match(line, /15:00/);
  result.traffic.timeStatus = "irregular";
  assert.match(resultReading(result, ko), /보류/);
  assert.doesNotMatch(resultReading(result, en), /1,050/);
  assert.match(resultReading(capacity, en), /below target/);
});
test("model control requires a configured server and the same revision as the displayed result", () => {
  const w = workspace([numeric("RX")]);
  w.localAI = true;
  w.koreanModel = true;
  const view = (revision) =>
    render(ResultReadout, {
      w,
      t: ko,
      record: { id: 7, revision, result: capacity },
    });
  assert.match(view(4), /로컬 AI 해설 자동 추가/);
  assert.match(view(4), /Qwen2.5 1.5B · 한국어 모델 연결됨/);
  assert.doesNotMatch(view(3), /로컬 AI 해설 자동 추가/);
});
test("each supported method has an actionable reading in both languages", () => {
  for (const method of [
    "summary",
    "onesample",
    "paired",
    "welch",
    "anova",
    "correlation",
    "regression",
    "capacity",
  ]) {
    const record = { ...capacity, spec: { ...capacity.spec, method } };
    assert.match(resultReading(record, ko), /[가-힣]/);
    assert.doesNotMatch(resultReading(record, en), /[가-힣]|undefined|NaN/);
  }
});
test("an hourly reading shows its source unit, the busiest hour and accessible controls", () => {
  const w = workspace([numeric("RX"), numeric("TX")]);
  w.network = { rx: 0, tx: 1, rxUnit: "Gbps", txUnit: "MB/s", time: -1 };
  w.quality.hours = {
    days: 2,
    rx: Array.from({ length: 24 }, (_, n) => (n === 16 ? 5 : 2)),
    tx: Array(24).fill(1),
  };
  const html = render(TableReadout, { w, t: ko, focus: 0 });
  assert.equal(html.match(/class="hourBars"/g).length, 1);
  assert.match(html, /16:00 – 17:00 · 5 Gbps/);
  assert.equal(html.match(/tabindex="0"/gi).length, 1);
  assert.ok(html.includes("시간대를 선택해 평균 확인"));
});
test("local two-group exploration is optional and omitted for apparent ID columns", () => {
  const measure = numeric("주문 수");
  measure.distribution.levels = {
    lower: { count: 5, mean: 2, max: 4 },
    upper: { count: 5, mean: 8, min: 6 },
  };
  const w = workspace([measure, { ...measure, name: "고객 번호" }]);
  assert.match(
    render(TableReadout, { w, t: ko, focus: 0 }),
    /낮은 그룹은 5개로 평균 2/,
  );
  assert.match(
    render(TableReadout, { w, t: en, focus: 0 }),
    /higher group starts at 6/,
  );
  assert.doesNotMatch(
    render(TableReadout, { w, t: ko, focus: 1 }),
    /levelDetails|GGUF/,
  );
});

test("group comparisons escape labels, handle signed values, ties, empty inputs and paging", async () => {
  const { GroupBars } = await import("./reportComponents.mjs");
  const bars = (values, page = 0, calendar = false) =>
    render(GroupBars, {
      t: en,
      metric: "sum",
      title: "Sum",
      reply: {
        excluded: 2,
        groups: values.map((sum, i) => ({
          name: i === 0 ? "<img>" : "Item " + i,
          count: 2,
          sum,
          mean: sum / 2,
        })),
      },
      page,
      calendar,
    });
  const html = bars([-5, 10, 20]);
  assert.doesNotMatch(html, /<img>|undefined|NaN|Infinity/);
  assert.match(html, /&lt;img&gt;/);
  assert.match(html, /Item 2” has the highest value at 20/);
  assert.match(html, /6 valid rows · 2 excluded/);
  assert.match(bars([0, 0]), /same value/);
  assert.match(bars([]), /No valid rows/);
  assert.match(bars(Array(13).fill(-3), 1, true), /Item 12/);
});
