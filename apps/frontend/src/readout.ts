import type { T } from "./lib";
import type { Diagnosis, Run } from "./diagnosis";

/*
 * Plain-language readout for non-specialists: strengths, weaknesses,
 * opportunities, risks and an action plan with targets. Every figure is taken
 * from engine runs in the review; nothing is forecast or invented. Whether
 * "higher is better" is a business judgement, so the user sets it per column.
 */
export type Polarity = "up" | "down" | "none";
export type Kind = "strength" | "weakness" | "opportunity" | "risk" | "note";
export type Item = {
  kind: Kind;
  code: string;
  columns: number[];
  score: number;
  values: Record<string, number | string>;
};
export type Horizon = "week" | "month" | "quarter" | "routine";
export type Action = { horizon: Horizon; code: string; columns: number[]; values: Record<string, number | string> };
export type Readout = { items: Item[]; actions: Action[]; measures: number[] };

export const KINDS: Kind[] = ["strength", "weakness", "opportunity", "risk"];
export const HORIZONS: Horizon[] = ["week", "month", "quarter", "routine"];
export const ALPHA = 0.05;
export const SHIFT = 0.1;
export const STRONG = 0.7;
export const VOLATILE = 0.5;
export const CONCENTRATED = 0.5;

const LOWER = /비용|원가|경비|지출|불량|결함|오류|에러|장애|고장|사고|지연|대기|소요|처리\s*시간|응답\s*시간|반품|환불|이탈|해지|불만|민원|결근|손실|부채|연체|폐기|재고일|cost|expense|defect|error|fail|incident|delay|latency|wait|return|refund|churn|complaint|loss|debt|overdue/i;
const RATIO = /율|률|%|비율|평균|단가|rate|ratio|percent|avg|average|price/i;

export function guessPolarity(name: string, network: boolean): Polarity {
  if (network) return "none";
  return LOWER.test(name) ? "down" : "up";
}
// Sums only make sense for amounts and counts, not rates or averages.
export function additive(name: string, min: number | null | undefined) {
  return min != null && min >= 0 && !RATIO.test(name);
}

const metric = (run: Run | undefined, key: string) => {
  const v = run?.metrics?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

export function readout(d: Diagnosis, cols: string[], polarity: Record<number, Polarity>): Readout {
  const items: Item[] = [];
  const summaries = new Map<number, Run>();
  for (const run of d.runs) if (run.method === "summary" && run.columns) summaries.set(run.columns[0], run);
  const measures = [...summaries.keys()].filter((i) => (metric(summaries.get(i), "sd") ?? 0) > 0);
  const pol = (i: number) => polarity[i] ?? guessPolarity(cols[i] ?? "", d.network?.includes(i) ?? false);
  const mean = (i: number) => metric(summaries.get(i), "mean");
  const min = (i: number) => metric(summaries.get(i), "min");

  for (const run of d.runs) {
    const [x, y] = run.columns ?? [];
    if (run.method === "trend" && run.early && run.late && typeof run.change === "number" && summaries.has(x)) {
      if (Math.abs(run.change) < SHIFT) continue;
      const p = pol(x);
      const good = (run.change > 0) === (p === "up");
      items.push({
        kind: p === "none" ? "note" : good ? "strength" : "weakness",
        code: p === "none" ? "trendNote" : good ? "trendGood" : "trendBad",
        columns: [x, y],
        score: Math.abs(run.change),
        values: {
          change: run.change, early: run.early.mean, late: run.late.mean,
          earlyStart: run.early.start, earlyEnd: run.early.end, lateStart: run.late.start, lateEnd: run.late.end,
        },
      });
    }
    if (run.method === "anova" && run.points && run.counts && summaries.has(x)) {
      const counts = new Map(run.counts.map(([g, n]) => [String(g), Number(n)]));
      const groups = run.points.map(([g, m]) => ({ name: String(g), mean: Number(m), n: counts.get(String(g)) ?? 0 }));
      const total = groups.reduce((s, g) => s + g.n, 0);
      if (groups.length < 2 || !total) continue;
      const overall = groups.reduce((s, g) => s + g.mean * g.n, 0) / total;
      const p = metric(run, "p");
      const sorted = [...groups].sort((a, b) => b.mean - a.mean);
      const [top, bottom] = [sorted[0], sorted[sorted.length - 1]];
      const base = { overall, groups: groups.length, p: p ?? 1 };
      if (p == null || p >= ALPHA) {
        items.push({ kind: "note", code: "groupSame", columns: [x, y], score: 0, values: base });
      } else if (pol(x) === "none") {
        items.push({ kind: "note", code: "groupSpread", columns: [x, y], score: 1, values: { ...base, top: top.name, topMean: top.mean, bottom: bottom.name, bottomMean: bottom.mean } });
      } else {
        const up = pol(x) === "up";
        const best = up ? top : bottom, worst = up ? bottom : top;
        const share = (g: { mean: number }) => (overall ? (g.mean - overall) / Math.abs(overall) : 0);
        items.push({ kind: "strength", code: "groupBest", columns: [x, y], score: Math.abs(share(best)), values: { ...base, group: best.name, mean: best.mean, diff: share(best), n: best.n } });
        const gap = up ? overall - worst.mean : worst.mean - overall;
        items.push({
          kind: "weakness", code: "groupWorst", columns: [x, y], score: Math.abs(share(worst)),
          values: { ...base, group: worst.name, mean: worst.mean, diff: share(worst), n: worst.n, gap,
            ...(additive(cols[x] ?? "", min(x)) ? { [up ? "gain" : "cut"]: gap * worst.n } : {}) },
        });
      }
      // Dependence on one group: only for amounts where more is better.
      if (pol(x) === "up" && additive(cols[x] ?? "", min(x)) && groups.length >= 3) {
        const sum = groups.reduce((s, g) => s + g.mean * g.n, 0);
        const lead = [...groups].sort((a, b) => b.mean * b.n - a.mean * a.n)[0];
        const share = sum > 0 ? (lead.mean * lead.n) / sum : 0;
        if (share >= CONCENTRATED)
          items.push({ kind: "risk", code: "concentration", columns: [x, y], score: share, values: { group: lead.name, share, groups: groups.length } });
      }
    }
    if (run.method === "regression" && x != null && y != null && summaries.has(x) && summaries.has(y)) {
      const corr = d.runs.find((r) => r.method === "correlation" && r.columns?.[0] === x && r.columns?.[1] === y);
      const r = metric(corr, "r"), slope = metric(run, "slope"), xMean = mean(x);
      if (r == null || slope == null || xMean == null || Math.abs(r) < STRONG || (metric(corr, "p") ?? 1) >= ALPHA) continue;
      const p = pol(y);
      const helps = (slope > 0) === (p === "up");
      items.push({
        kind: p === "none" ? "note" : helps ? "opportunity" : "risk",
        code: p === "none" ? "linkNote" : helps ? "lever" : "drag",
        columns: [x, y],
        score: Math.abs(r),
        values: { r, slope, xMean, yMean: mean(y) ?? 0, xTarget: xMean * 1.1, delta: xMean * 0.1 * slope, r2: metric(run, "r2") ?? r * r },
      });
    }
  }
  for (const i of measures) {
    const m = mean(i), sd = metric(summaries.get(i), "sd");
    if (m && sd != null && (min(i) ?? -1) >= 0 && sd / Math.abs(m) >= VOLATILE)
      items.push({
        kind: pol(i) === "none" ? "note" : "risk", code: "volatile", columns: [i], score: sd / Math.abs(m),
        values: { cv: sd / Math.abs(m), mean: m, low: metric(summaries.get(i), "q1") ?? 0, high: metric(summaries.get(i), "q3") ?? 0 },
      });
  }
  if (d.health.score < 70)
    items.push({ kind: "risk", code: "dataTrust", columns: [], score: (100 - d.health.score) / 100, values: { score: d.health.score } });
  if (d.rows < 30)
    items.push({ kind: "risk", code: "fewRows", columns: [], score: 0.5, values: { rows: d.rows } });
  const order: Kind[] = [...KINDS, "note"];
  items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.score - a.score);
  return { items, actions: actions(items, d), measures };
}

function actions(items: Item[], d: Diagnosis): Action[] {
  const out: Action[] = [];
  if (d.health.score < 90) out.push({ horizon: "week", code: "cleanFirst", columns: [], values: { score: d.health.score } });
  for (const it of items) {
    const v = it.values;
    if (it.code === "groupWorst") out.push({ horizon: "month", code: "liftWorst", columns: it.columns, values: v });
    if (it.code === "trendBad") out.push({ horizon: "month", code: "findDrop", columns: it.columns, values: v });
    if (it.code === "concentration") out.push({ horizon: "month", code: "spreadRisk", columns: it.columns, values: v });
    if (it.code === "volatile" && it.kind === "risk") out.push({ horizon: "month", code: "steady", columns: it.columns, values: v });
    if (it.code === "drag") out.push({ horizon: "month", code: "watchDrag", columns: it.columns, values: v });
    if (it.code === "lever") out.push({ horizon: "quarter", code: "testLever", columns: it.columns, values: v });
    if (it.code === "groupBest") out.push({ horizon: "quarter", code: "copyBest", columns: it.columns, values: v });
    if (it.code === "trendGood") out.push({ horizon: "quarter", code: "keepGrowth", columns: it.columns, values: v });
  }
  out.push({ horizon: "routine", code: "review", columns: [], values: {} });
  return out.sort((a, b) => HORIZONS.indexOf(a.horizon) - HORIZONS.indexOf(b.horizon));
}

/* ── Wording ── */
export function plain(n: number | string | null | undefined) {
  if (typeof n === "string") return n;
  if (n == null || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  return n.toLocaleString("ko-KR", { maximumFractionDigits: a >= 100 ? 0 : a >= 1 ? 1 : 3 });
}
const pc = (n: number | string) => (typeof n === "number" ? Math.round(Math.abs(n) * 1000) / 10 + "%" : String(n));
const q = (s: string | undefined) => "‘" + (s ?? "") + "’";
// Pick 이/가, 을/를, 은/는, 와/과 from the final sound of the quoted word.
function final(ch: string) {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code >= 0 && code <= 11171) return code % 28 !== 0;
  return /[013678lmnr]/i.test(ch);
}
const PAIRS: Record<string, [string, string]> = { "이(가)": ["이", "가"], "을(를)": ["을", "를"], "은(는)": ["은", "는"], "와(과)": ["과", "와"] };
export function josa(text: string) {
  return text.replace(/(.)’(이\(가\)|을\(를\)|은\(는\)|와\(과\))/g, (_m, ch: string, pair: string) => {
    const [after, open] = PAIRS[pair];
    return ch + "’" + (final(ch) ? after : open);
  });
}

export function kindLabel(t: T): Record<Kind, [string, string]> {
  return {
    strength: [t("강점", "Strengths"), t("지금 잘되고 있는 것", "What is going well")],
    weakness: [t("약점", "Weaknesses"), t("평균보다 뒤처진 것", "What lags behind")],
    opportunity: [t("기회", "Opportunities"), t("키우면 결과가 좋아질 수 있는 것", "Levers worth testing")],
    risk: [t("위험", "Risks"), t("주의하지 않으면 손해가 될 수 있는 것", "What could hurt")],
    note: [t("참고", "Notes"), t("강점·약점으로 보기 어려운 관찰입니다", "Observations that are neither strengths nor weaknesses")],
  };
}
export function horizonLabel(t: T): Record<Horizon, [string, string]> {
  return {
    week: [t("이번 주", "This week"), t("결론을 믿을 수 있게 자료부터 정리", "Make the data trustworthy")],
    month: [t("이번 달", "This month"), t("약점과 위험을 줄이는 일", "Reduce weaknesses and risks")],
    quarter: [t("다음 분기", "Next quarter"), t("강점과 기회를 키우는 일", "Grow strengths and opportunities")],
    routine: [t("정기 점검", "Routine"), t("같은 기준으로 다시 확인", "Check again on the same basis")],
  };
}
export const polarityLabel = (t: T): Record<Polarity, string> => ({
  up: t("높을수록 좋음", "Higher is better"),
  down: t("낮을수록 좋음", "Lower is better"),
  none: t("판단 안 함", "No direction"),
});

export function itemText(it: Item, cols: string[], t: T): { title: string; body: string } {
  const out = rawItem(it, cols, t);
  return { title: josa(out.title), body: josa(out.body) };
}
function rawItem(it: Item, cols: string[], t: T): { title: string; body: string } {
  const [a, b] = it.columns.map((i) => q(cols[i]));
  const v = it.values;
  const period = t(`앞 기간(${v.earlyStart}~${v.earlyEnd}) 평균 ${plain(v.early)} → 뒤 기간(${v.lateStart}~${v.lateEnd}) 평균 ${plain(v.late)}`, `Earlier (${v.earlyStart}–${v.earlyEnd}) mean ${plain(v.early)} → later (${v.lateStart}–${v.lateEnd}) mean ${plain(v.late)}`);
  const up = Number(v.change) > 0;
  switch (it.code) {
    case "trendGood":
    case "trendBad":
    case "trendNote":
      return {
        title: up ? t(`${a}이(가) 최근 ${pc(v.change)} 늘었습니다`, `${a} rose ${pc(v.change)} recently`) : t(`${a}이(가) 최근 ${pc(v.change)} 줄었습니다`, `${a} fell ${pc(v.change)} recently`),
        body: period + t(". 관찰한 날짜를 절반으로 나눠 비교했습니다.", ". Observed dates split in half."),
      };
    case "groupBest":
      return {
        title: t(`${b} 중 ${q(String(v.group))}의 ${a}이(가) 가장 좋습니다`, `${q(String(v.group))} leads on ${a} among ${b}`),
        body: t(`평균 ${plain(v.mean)}으로 전체 평균 ${plain(v.overall)} 대비 ${pc(v.diff)} ${Number(v.diff) > 0 ? "높습니다" : "낮습니다"} (${v.n}건). 항목 간 차이는 우연으로 보기 어렵습니다.`, `Mean ${plain(v.mean)}, ${pc(v.diff)} ${Number(v.diff) > 0 ? "above" : "below"} the overall ${plain(v.overall)} (${v.n} rows). The gap is unlikely to be chance.`),
      };
    case "groupWorst":
      return {
        title: t(`${b} 중 ${q(String(v.group))}의 ${a}이(가) 가장 뒤처집니다`, `${q(String(v.group))} lags on ${a} among ${b}`),
        body: t(`평균 ${plain(v.mean)}으로 전체 평균 ${plain(v.overall)} 대비 ${pc(v.diff)} ${Number(v.diff) > 0 ? "높습니다" : "낮습니다"} (${v.n}건).`, `Mean ${plain(v.mean)}, ${pc(v.diff)} off the overall ${plain(v.overall)} (${v.n} rows).`) +
          (v.gain != null ? t(` 전체 평균 수준으로 개선하면 같은 건수 기준 합계가 약 ${plain(v.gain)} 늘어납니다.`, ` Bringing it to the overall level would add about ${plain(v.gain)} to the total.`) : "") +
          (v.cut != null ? t(` 전체 평균 수준으로 낮추면 같은 건수 기준 합계가 약 ${plain(v.cut)} 줄어듭니다.`, ` Bringing it to the overall level would cut about ${plain(v.cut)} from the total.`) : ""),
      };
    case "groupSpread":
      return {
        title: t(`${b}에 따라 ${a}이(가) 뚜렷하게 다릅니다`, `${a} clearly differs by ${b}`),
        body: t(`가장 높은 ${q(String(v.top))} ${plain(v.topMean)}, 가장 낮은 ${q(String(v.bottom))} ${plain(v.bottomMean)}.`, `Highest ${q(String(v.top))} ${plain(v.topMean)}, lowest ${q(String(v.bottom))} ${plain(v.bottomMean)}.`),
      };
    case "groupSame":
      return {
        title: t(`${b}에 따른 ${a}의 차이는 우연 수준입니다`, `${a} does not clearly differ by ${b}`),
        body: t("항목별로 다르게 대응할 근거가 아직 부족합니다. 자료가 더 쌓이면 다시 확인하세요.", "There is not yet evidence to treat the groups differently."),
      };
    case "concentration":
      return {
        title: t(`${a}의 ${pc(v.share)}가 ${q(String(v.group))}에서 나옵니다`, `${pc(v.share)} of ${a} comes from ${q(String(v.group))}`),
        body: t(`${v.groups}개 항목 중 한 곳에 의존도가 높습니다. 그곳이 흔들리면 전체가 크게 흔들립니다.`, `One of ${v.groups} groups carries most of the total.`),
      };
    case "volatile":
      return {
        title: t(`${a}의 값이 들쭉날쭉합니다`, `${a} swings widely`),
        body: t(`흔들림이 평균의 ${pc(v.cv)} 수준입니다. 절반의 값이 ${plain(v.low)}~${plain(v.high)} 사이에 있습니다.`, `Spread is ${pc(v.cv)} of the mean; the middle half lies in ${plain(v.low)}–${plain(v.high)}.`),
      };
    case "lever":
    case "drag":
    case "linkNote":
      return {
        title: it.code === "lever"
          ? t(`${a}이(가) 많을수록 ${b}도 좋아집니다`, `More ${a} goes with better ${b}`)
          : it.code === "drag"
            ? t(`${a}이(가) 많을수록 ${b}이(가) 나빠집니다`, `More ${a} goes with worse ${b}`)
            : t(`${a}와(과) ${b}은(는) 함께 움직입니다`, `${a} and ${b} move together`),
        body: t(`${a}이(가) 1 많은 행은 ${b}이(가) 평균 ${plain(v.slope)} ${Number(v.slope) > 0 ? "많습니다" : "적습니다"}. ${b} 변동의 ${pc(v.r2)}가 이 관계로 설명됩니다. 함께 움직일 뿐 원인이라는 뜻은 아닙니다.`, `Each extra 1 of ${a} goes with ${plain(v.slope)} ${b}. The relation explains ${pc(v.r2)} of the variation. It is association, not proof of cause.`),
      };
    case "dataTrust":
      return {
        title: t(`자료 준비 점수가 ${v.score}점입니다`, `Data readiness is ${v.score}`),
        body: t("빈칸·형식 오류·중복이 결론을 흔들 수 있습니다. 데이터 점검 탭의 즉시 조치를 먼저 처리하세요.", "Blanks, errors and duplicates can sway conclusions. Fix them first."),
      };
    case "fewRows":
      return {
        title: t(`자료가 ${v.rows}행뿐입니다`, `Only ${v.rows} rows`),
        body: t("행이 적으면 우연한 차이를 결론으로 오해하기 쉽습니다. 30행 이상으로 다시 확인하세요.", "Few rows make chance look like a pattern. Recheck with 30+ rows."),
      };
    default:
      return { title: it.code, body: "" };
  }
}

export function actionText(x: Action, cols: string[], t: T): { task: string; target: string; check: string } {
  const out = rawAction(x, cols, t);
  return { task: josa(out.task), target: josa(out.target), check: josa(out.check) };
}
function rawAction(x: Action, cols: string[], t: T): { task: string; target: string; check: string } {
  const [a, b] = x.columns.map((i) => q(cols[i]));
  const v = x.values;
  switch (x.code) {
    case "cleanFirst":
      return { task: t("데이터 점검 탭의 즉시 조치(형식 오류·중복·빈칸)를 처리합니다.", "Clear the immediate fixes in the data check tab."), target: t(`자료 준비 점수 ${v.score}점 → 90점 이상`, `Readiness ${v.score} → 90+`), check: t("정리 후 이 화면에서 다시 분석", "Rerun after cleaning") };
    case "liftWorst":
      return {
        task: t(`${q(String(v.group))}의 ${a}이(가) 낮은 이유를 담당자와 확인하고 개선안을 정합니다.`, `Find why ${q(String(v.group))} lags on ${a} and agree on a fix.`),
        target: t(`${a} 평균 ${plain(v.mean)} → 전체 평균 ${plain(v.overall)}`, `${a} mean ${plain(v.mean)} → ${plain(v.overall)}`) + (v.gain != null || v.cut != null ? t(` (합계 약 ${plain(v.gain ?? v.cut)} 개선)`, ` (≈${plain(v.gain ?? v.cut)} in total)`) : ""),
        check: t(`다음 자료에서 ${b}별 평균 비교`, `Compare by ${b} next time`),
      };
    case "findDrop":
      return { task: t(`${a}이(가) 나빠지기 시작한 시점과 그때 바뀐 일(가격·인력·계절·정책)을 찾습니다.`, `Find when ${a} turned and what changed then.`), target: t(`뒤 기간 평균 ${plain(v.late)} → 앞 기간 수준 ${plain(v.early)}`, `Later mean ${plain(v.late)} → earlier ${plain(v.early)}`), check: t("월별 비교 차트로 매달 확인", "Check monthly in the comparison chart") };
    case "spreadRisk":
      return { task: t(`${q(String(v.group))} 외 항목의 비중을 늘릴 방법을 정합니다.`, `Plan to grow groups other than ${q(String(v.group))}.`), target: t(`한 항목 비중 ${pc(v.share)} → 50% 미만`, `Largest share ${pc(v.share)} → under 50%`), check: t("분기마다 항목별 합계 비중 확인", "Check shares each quarter") };
    case "steady":
      return { task: t(`${a}이(가) 특히 높거나 낮았던 행을 골라 공통점을 찾고 기준(최소·최대)을 정합니다.`, `Look at extreme rows of ${a} for common causes and set limits.`), target: t(`대부분의 값을 ${plain(v.low)}~${plain(v.high)} 안으로`, `Keep most values within ${plain(v.low)}–${plain(v.high)}`), check: t("다음 자료에서 흔들림 비율 비교", "Compare the swing next time") };
    case "watchDrag":
      return { task: t(`${a}이(가) 늘 때 ${b}이(가) 나빠지는 이유를 확인하고 상한선을 검토합니다.`, `Check why ${b} worsens as ${a} grows and consider a cap.`), target: t(`${a}이(가) 평균 ${plain(v.xMean)}을 넘는 구간 관리`, `Manage periods with ${a} above ${plain(v.xMean)}`), check: t("다음 자료에서 같은 관계 재확인", "Recheck the relation next time") };
    case "testLever":
      return { task: t(`${a}을(를) 일부 기간·지점에서 10% 늘려 보는 작은 시험을 계획합니다.`, `Pilot a 10% increase in ${a} in one place or period.`), target: t(`${a} 평균 ${plain(v.xMean)} → ${plain(v.xTarget)}일 때 ${b} 평균 약 ${plain(Number(v.yMean) + Number(v.delta))} 기대(현재 ${plain(v.yMean)})`, `${a} ${plain(v.xMean)} → ${plain(v.xTarget)}; expect ${b} ≈ ${plain(Number(v.yMean) + Number(v.delta))} (now ${plain(v.yMean)})`), check: t("시험 전후 자료를 이어 붙여 비교 (관계는 원인이 아닐 수 있음)", "Compare before/after; the relation may not be causal") };
    case "copyBest":
      return { task: t(`${q(String(v.group))}에서 잘되는 방식을 정리해 다른 ${b}에 적용할 후보를 만듭니다.`, `Document what works in ${q(String(v.group))} and apply it elsewhere.`), target: t(`${q(String(v.group))} 평균 ${plain(v.mean)} 유지, 다른 항목은 전체 평균 ${plain(v.overall)} 이상`, `Keep ${plain(v.mean)}; others to ${plain(v.overall)}+`), check: t(`분기마다 ${b}별 비교`, `Compare by ${b} quarterly`) };
    case "keepGrowth":
      return { task: t(`${a}이(가) 좋아진 원인을 기록하고 계속할 일을 정합니다.`, `Record why ${a} improved and keep doing it.`), target: t(`뒤 기간 평균 ${plain(v.late)} 이상 유지`, `Keep the mean at ${plain(v.late)}+`), check: t("월별로 이어서 확인", "Check monthly") };
    case "review":
      return { task: t("다음 달 자료를 같은 형식으로 이어 붙이고 이 화면을 다시 실행합니다.", "Append next month in the same format and rerun."), target: t("목표 달성 여부와 강점·약점 변화 기록", "Record progress against targets"), check: t("결론과 계획을 보고서로 저장해 비교", "Save the report each time to compare") };
    default:
      return { task: x.code, target: "", check: "" };
  }
}

export function headline(r: Readout, cols: string[], t: T) {
  const best = r.items.find((i) => i.kind === "strength" || i.kind === "opportunity");
  const worst = r.items.find((i) => i.kind === "weakness" || i.kind === "risk");
  if (!best && !worst) return t("뚜렷한 강점이나 약점은 아직 보이지 않습니다. 판단 기준을 확인하거나 자료를 더 모아 보세요.", "No clear strengths or weaknesses yet. Check the directions or add data.");
  const s = best ? itemText(best, cols, t).title : "";
  const w = worst ? itemText(worst, cols, t).title : "";
  if (s && w) return t(`${s}. 다만 ${w}.`, `${s}. However, ${w.charAt(0).toLowerCase() + w.slice(1)}.`);
  return (s || w) + ".";
}

/* Report section. Every user-derived string goes through esc. */
export function readoutHTML(r: Readout, cols: string[], t: T, esc: (s: unknown) => string, directions: string) {
  const kinds = kindLabel(t), horizons = horizonLabel(t);
  const cards = KINDS.map((k) => {
    const list = r.items.filter((i) => i.kind === k);
    const body = list.length
      ? `<ul>${list.map((i) => { const x = itemText(i, cols, t); return `<li><b>${esc(x.title)}</b><br><small>${esc(x.body)}</small></li>`; }).join("")}</ul>`
      : `<p><small>${esc(t("해당 없음", "None found"))}</small></p>`;
    return `<section class="${k}"><h3>${esc(kinds[k][0])}</h3>${body}</section>`;
  }).join("");
  const rows = r.actions.map((a) => {
    const x = actionText(a, cols, t);
    return `<tr><td>${esc(horizons[a.horizon][0])}</td><td>${esc(x.task)}</td><td>${esc(x.target)}</td><td>${esc(x.check)}</td></tr>`;
  }).join("");
  return `<h2>${esc(t("한눈에 보는 결론", "Conclusion at a glance"))}</h2><p class="headline">${esc(headline(r, cols, t))}</p>
<p><small>${esc(t("판단 기준", "Directions"))}: ${esc(directions)}</small></p><div class="bz">${cards}</div>
<h2>${esc(t("실행 계획", "Action plan"))}</h2><table class="actions"><thead><tr><th>${esc(t("언제", "When"))}</th><th>${esc(t("할 일", "Task"))}</th><th>${esc(t("목표", "Target"))}</th><th>${esc(t("확인 방법", "Check"))}</th></tr></thead><tbody>${rows}</tbody></table>
<p><small>${esc(t("모든 수치는 이 파일에서 계산한 값입니다. ‘함께 움직임’은 원인을 뜻하지 않으며 목표는 현재 자료 기준의 제안입니다.", "All figures come from this file. Moving together is not cause; targets are suggestions based on current data."))}</small></p>`;
}
