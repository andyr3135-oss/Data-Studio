import type { T } from "./lib";

// Mirrors apps/backend/diagnosis.py. All figures come from the server response.
export type Severity = "critical" | "warning" | "info" | "good";
export type Phase = "now" | "verify" | "analyze" | "operate";
export type Finding = {
  code: string;
  severity: Severity;
  area: string;
  columns: number[];
  evidence: Record<string, number | string>;
  solution: string;
  signal: string | null;
};
export type Step = {
  phase: Phase;
  code: string;
  columns: number[];
  from: string | null;
};
export type Env = {
  index: number;
  name: string;
  kind: string;
  valid: number;
  missing: number;
  bad: number;
  unique: number;
  outliers: number;
  identifier: boolean;
  mean?: number | null;
  median?: number;
  min?: number;
  max?: number;
  p95?: number;
};
export type Pair = { x: number; y: number; n: number; r: number; rho: number | null };
export type Run = {
  method: string;
  engine: string;
  version?: string;
  library?: string;
  n?: number;
  excluded?: number;
  issues?: string[];
  metrics?: Record<string, number | null>;
  points?: [string | number, number][];
  counts?: [string, number][];
  columns?: number[];
  pairs?: Pair[];
  early?: { start: string; end: string; n: number; mean: number };
  late?: { start: string; end: string; n: number; mean: number };
  change?: number;
};
export type Diagnosis = {
  rev: number;
  engine: string;
  rows: number;
  health: { score: number; deductions: { code: string; points: number }[] };
  environment: Env[];
  runs: Run[];
  findings: Finding[];
  plan: Step[];
  thresholds: Record<string, number>;
  network?: number[];
};
export type Brief = { meaning: string; next: string; signal: string };

export const PHASES: Phase[] = ["now", "verify", "analyze", "operate"];

export function fmt(n: number | null | undefined, digits = 4) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n !== 0 && Math.abs(n) < 0.0001) return n.toExponential(2);
  return n.toLocaleString("en-US", { maximumFractionDigits: digits });
}
export const pct = (share: number | string | undefined) =>
  typeof share === "number" ? fmt(share * 100, 1) + "%" : "—";
export function pValue(p: number | null | undefined) {
  if (p == null || !Number.isFinite(p)) return "—";
  return p < 0.0001 ? "< 0.0001" : fmt(p, 4);
}

const plural = (n: unknown, one: string, many: string) => `${n} ${Number(n) === 1 ? one : many}`;
const quote = (name: string | undefined) => (name ? "“" + name + "”" : "");
function names(cols: string[], f: { columns: number[] }) {
  return f.columns.map((i) => quote(cols[i]));
}

export function severityLabel(t: T): Record<Severity, string> {
  return {
    critical: t("즉시 조치", "Fix now"),
    warning: t("확인 필요", "Review"),
    info: t("분석 기회", "Opportunity"),
    good: t("양호", "Good"),
  };
}
export function areaLabel(t: T): Record<string, string> {
  return {
    quality: t("자료 품질", "Data quality"),
    distribution: t("분포", "Distribution"),
    relation: t("관계", "Relationship"),
    trend: t("추세", "Trend"),
    groups: t("집단 비교", "Groups"),
    network: t("회선", "Network"),
  };
}
export function phaseLabel(t: T): Record<Phase, [string, string]> {
  return {
    now: [t("1단계 · 지금 정리", "Step 1 · Clean now"), t("계산을 왜곡하는 자료 오류를 먼저 고칩니다.", "Fix errors that distort every calculation.")],
    verify: [t("2단계 · 원본 대조", "Step 2 · Verify"), t("이상값과 표본 제약을 원본과 대조합니다.", "Check outliers and sample limits against the source.")],
    analyze: [t("3단계 · 심화 분석", "Step 3 · Analyze"), t("발견한 관계와 차이를 승인된 분석으로 확인합니다.", "Confirm relations and differences with approved methods.")],
    operate: [t("4단계 · 운영과 재진단", "Step 4 · Operate"), t("보고서를 남기고 새 자료가 오면 같은 기준으로 다시 진단합니다.", "Keep the report and rerun the same review on new data.")],
  };
}
export function deductionLabel(t: T): Record<string, string> {
  return {
    format: t("형식 오류", "Format errors"),
    missing: t("빈칸", "Blank cells"),
    duplicates: t("중복 행", "Duplicate rows"),
    outliers: t("이상값", "Outliers"),
    sample: t("행 30개 미만", "Under 30 rows"),
    measures: t("분석할 숫자 열 없음", "No numeric measure"),
  };
}
export function healthLabel(score: number, t: T) {
  if (score >= 90) return t("바로 분석 가능", "Ready");
  if (score >= 70) return t("정리 후 분석", "Clean first");
  return t("정리 우선", "Needs cleaning");
}

export function findingTitle(f: Finding, cols: string[], t: T) {
  const [a, b] = names(cols, f);
  const e = f.evidence;
  switch (f.code) {
    case "format": return t(`${a}에 형식이 맞지 않는 값 ${e.bad}개`, `${plural(e.bad, "invalid value", "invalid values")} in ${a}`);
    case "missing": return t(`${a}에 빈칸 ${e.missing}개 (${pct(e.share)})`, `${plural(e.missing, "blank", "blanks")} in ${a} (${pct(e.share)})`);
    case "duplicates": return t(`완전히 같은 행 ${e.duplicates}개`, plural(e.duplicates, "duplicate row", "duplicate rows"));
    case "constant": return t(`${a}의 값이 모두 같음`, `${a} is constant`);
    case "outliers": return t(`${a}에 이상값 ${e.outliers}개 (${pct(e.share)})`, `${plural(e.outliers, "outlier", "outliers")} in ${a} (${pct(e.share)})`);
    case "skew": return t(`${a}는 한쪽으로 치우친 분포`, `${a} is skewed`);
    case "small": return t(`${a}의 유효 표본 ${e.n}개`, `Only ${e.n} valid values in ${a}`);
    case "masked": return t(`극단값이 ${a}와 ${b}의 관계를 가림`, `Extreme values hide the ${a}–${b} relation`);
    case "redundant": return t(`${a}와 ${b}가 거의 같은 정보`, `${a} and ${b} are nearly identical`);
    case "relation": return t(`${a}와 ${b}의 강한 선형 관계`, `Strong linear relation: ${a} and ${b}`);
    case "relationWeak": return t(`${a}와 ${b}의 약한 선형 관계`, `Weak linear relation: ${a} and ${b}`);
    case "trend":
      return Number(e.change) > 0
        ? t(`${a} 기간 후반 평균 ${pct(e.change)} 상승`, `${a} later average up ${pct(e.change)}`)
        : t(`${a} 기간 후반 평균 ${pct(Math.abs(Number(e.change)))} 하락`, `${a} later average down ${pct(Math.abs(Number(e.change)))}`);
    case "groups": return t(`${b}별 ${a} 평균 차이가 뚜렷함`, `${a} differs by ${b}`);
    case "groupsFlat": return t(`${b}별 ${a} 평균 차이가 뚜렷하지 않음`, `${a} does not clearly differ by ${b}`);
    case "imbalance": return t(`${a} 항목별 표본 수 불균형`, `Unbalanced groups in ${a}`);
    case "peakHour": return t(`${a} 사용량이 ${e.hour}시대에 집중`, `${a} peaks at ${e.hour}:00`);
    case "capacityPending": return t("회선 용량 판단에 계약 속도가 필요함", "Capacity review needs the contracted rate");
    case "clean": return t("형식 오류·빈칸·중복 행 없음", "No format errors, blanks or duplicates");
    default: return f.code;
  }
}

export function findingEvidence(f: Finding, t: T) {
  const e = f.evidence;
  switch (f.code) {
    case "format": return t(`유효값 ${fmt(Number(e.valid))}개 중 숫자·날짜로 읽을 수 없는 값은 계산에서 제외됩니다.`, `Of ${fmt(Number(e.valid))} filled cells, unreadable values are excluded.`);
    case "missing": return t(`전체 행 대비 ${pct(e.share)}가 비어 있습니다. 기준 ${pct(MISSING)} 이상이면 확인 필요로 분류합니다.`, `${pct(e.share)} of rows are blank. ${pct(MISSING)} or more is flagged for review.`);
    case "duplicates": return t(`전체 ${fmt(Number(e.rows))}행 중 ${e.duplicates}행이 앞선 행과 같습니다.`, `${e.duplicates} of ${fmt(Number(e.rows))} rows ${Number(e.duplicates) === 1 ? "repeats" : "repeat"} an earlier row.`);
    case "constant": return t(`유효값 ${e.n}개가 모두 ${fmt(Number(e.value))}입니다.`, `All ${e.n} values equal ${fmt(Number(e.value))}.`);
    case "outliers": return t(`사분위 범위(Q1 ${fmt(Number(e.q1))} · Q3 ${fmt(Number(e.q3))})의 1.5배를 벗어난 값입니다. 범위 ${fmt(Number(e.min))} ~ ${fmt(Number(e.max))}.`, `Beyond 1.5×IQR (Q1 ${fmt(Number(e.q1))}, Q3 ${fmt(Number(e.q3))}). Range ${fmt(Number(e.min))}–${fmt(Number(e.max))}.`);
    case "skew": return t(`평균 ${fmt(Number(e.mean))}, 중앙값 ${fmt(Number(e.median))}, 표준편차 ${fmt(Number(e.sd))}. 차이가 표준편차의 30% 이상입니다.`, `Mean ${fmt(Number(e.mean))}, median ${fmt(Number(e.median))}, SD ${fmt(Number(e.sd))}; gap ≥ 30% of SD.`);
    case "small": return t("30개 미만이면 기간이나 표본을 늘려 다시 확인합니다.", "Under 30 values; extend the period or sample.");
    case "masked": return t(`피어슨 r ${fmt(Number(e.r), 3)}이지만 순위 상관 ρ ${fmt(Number(e.rho), 3)} (n=${e.n}). 소수의 극단값이 직선 관계를 가리고 있습니다.`, `Pearson r ${fmt(Number(e.r), 3)} but Spearman ρ ${fmt(Number(e.rho), 3)} (n=${e.n}). A few extreme values hide the linear pattern.`);
    case "redundant":
    case "relation":
    case "relationWeak": return t(`r ${fmt(Number(e.r), 3)} · 95% 신뢰구간 ${fmt(Number(e.low), 3)} ~ ${fmt(Number(e.high), 3)} · p ${pValue(Number(e.p))} · n=${e.n}. 상관은 원인을 뜻하지 않습니다.`, `r ${fmt(Number(e.r), 3)} · 95% CI ${fmt(Number(e.low), 3)}–${fmt(Number(e.high), 3)} · p ${pValue(Number(e.p))} · n=${e.n}. Correlation is not causation.`);
    case "trend": return t(`${e.earlyStart}~${e.earlyEnd} 평균 ${fmt(Number(e.early))} → ${e.lateStart}~${e.lateEnd} 평균 ${fmt(Number(e.late))}. 관찰한 날짜를 절반으로 나눈 비교입니다.`, `${e.earlyStart}–${e.earlyEnd} mean ${fmt(Number(e.early))} → ${e.lateStart}–${e.lateEnd} mean ${fmt(Number(e.late))}; observed dates split in half.`);
    case "groups":
    case "groupsFlat": return t(`일원분산분석 F ${fmt(Number(e.f), 3)} · p ${pValue(Number(e.p))} · η² ${fmt(Number(e.eta), 3)} · ${e.groups}개 항목 (표본 ${e.minN}~${e.maxN}개).`, `One-way ANOVA F ${fmt(Number(e.f), 3)} · p ${pValue(Number(e.p))} · η² ${fmt(Number(e.eta), 3)} · ${e.groups} groups (n ${e.minN}–${e.maxN}).`);
    case "imbalance": return t(`가장 큰 항목의 표본(${e.maxN})이 가장 작은 항목(${e.minN})의 두 배를 넘습니다.`, `The largest group (${e.maxN}) is over twice the smallest (${e.minN}).`);
    case "peakHour": return t(`${e.days}일 평균으로 최고 시간대 ${fmt(Number(e.peak))}, 하루 평균 ${fmt(Number(e.mean))}.`, `Over ${e.days} days the peak hour averages ${fmt(Number(e.peak))} vs ${fmt(Number(e.mean))} daily.`);
    case "capacityPending": return t("계약 속도와 목표 사용률을 입력해야 사용률과 증설 시점을 계산합니다.", "Enter the contracted rate and target to compute utilization.");
    case "clean": return t(`${fmt(Number(e.rows))}행 × ${e.columns}열 전체를 점검했습니다.`, `Checked all ${fmt(Number(e.rows))} rows × ${e.columns} columns.`);
    default: return "";
  }
}
const MISSING = 0.05;

export function solutionText(code: string, cols: string[], s: { columns: number[] }, t: T) {
  const [a, b] = names(cols, s);
  const map: Record<string, string> = {
    fixFormat: t(`데이터 편집에서 ${a}의 잘못된 값을 원본과 대조해 고치거나 열 유형을 지정합니다.`, `Correct invalid values in ${a} or set its column type.`),
    fillMissing: t(`${a}의 빈칸이 측정 누락인지 확인하고, 전처리에서 행 제거 또는 중앙값 채우기를 선택합니다.`, `Decide whether blanks in ${a} are missing measurements; remove rows or fill with the median.`),
    dedupe: t("전처리의 ‘중복 행 제거’로 같은 행을 정리합니다. 실제로 반복된 기록이면 유지합니다.", "Remove duplicate rows in Prepare, unless repeats are genuine."),
    reviewOutliers: t(`${a}의 극단값 행을 원본과 대조해 입력 오류면 고치고, 실제 사건이면 사유를 기록합니다.`, `Check extreme rows in ${a}; fix entry errors or document real events.`),
    dropConstant: t(`${a}은 분석 대상에서 제외하거나 측정 방식을 확인합니다.`, `Exclude ${a} from analysis or check how it is recorded.`),
    collectMore: t(`${a}의 관측 기간을 늘리거나 다른 기간 자료를 이어 붙여 다시 진단합니다.`, `Extend the period for ${a} or append more data, then rerun.`),
    dropRedundant: t(`${a}와 ${b} 중 하나만 분석에 사용합니다.`, `Use only one of ${a} and ${b}.`),
    balanceGroups: t(`${a}의 작은 항목은 합치거나 표본을 보강한 뒤 비교합니다.`, `Merge small categories in ${a} or add samples before comparing.`),
    regression: t(`${a}로 ${b}의 변화량을 단순 선형회귀로 추정합니다.`, `Estimate how ${b} changes with ${a} using regression.`),
    scatter: t(`${a}와 ${b}의 산점도를 보고 곡선 관계나 일부 점의 영향을 확인합니다.`, `Inspect the ${a}–${b} scatter for curves or influential points.`),
    compareGroups: t(`${b} 항목을 둘씩 골라 Welch t 검정으로 어느 항목이 다른지 확인합니다.`, `Compare pairs of ${b} with Welch t tests.`),
    keepGroups: t("항목 간 차이를 근거로 한 결정은 보류합니다.", "Hold decisions that rely on group differences."),
    watchTrend: t(`항목별 비교 차트에서 ${a}를 월별로 보고 변화가 시작된 시점과 사유를 확인합니다.`, `Chart ${a} by month to find when and why it changed.`),
    useMedian: t(`${a}를 보고할 때 평균과 함께 중앙값을 사용합니다.`, `Report the median alongside the mean for ${a}.`),
    capacity: t("분석에서 계약 속도와 목표 사용률을 입력해 회선 용량을 점검합니다.", "Run the capacity review with the contracted rate and target."),
    keepVersion: t("현재 버전을 기준본으로 두고 분석을 시작합니다.", "Keep this version as the baseline and start analysis."),
    saveReport: t("이 진단 보고서를 HTML 또는 PDF로 저장해 결정의 근거로 남깁니다.", "Save this review as HTML or PDF as decision evidence."),
    rediagnose: t("새 파일을 이어 붙이거나 수정한 뒤 같은 엔진으로 다시 진단해 점수와 항목을 비교합니다.", "After new data or edits, rerun the review with the same engine and compare."),
    monthly: t("월별 회선 비교에서 다음 달 자료와 P95를 비교합니다.", "Compare next month’s P95 in the monthly link review."),
  };
  return map[code] ?? code;
}
export function doneText(code: string, t: T) {
  const map: Record<string, string> = {
    fixFormat: t("완료 기준: 재진단에서 형식 오류 0개", "Done when: zero format errors on rerun"),
    fillMissing: t("완료 기준: 빈칸 처리 기준을 기록하고 재진단", "Done when: a blank rule is recorded and rerun"),
    dedupe: t("완료 기준: 중복 행 0개 또는 유지 사유 기록", "Done when: zero duplicates or a reason recorded"),
    reviewOutliers: t("완료 기준: 극단값 행마다 수정 또는 유지 사유", "Done when: each extreme row is fixed or explained"),
    dropConstant: t("완료 기준: 분석 열 목록에서 제외", "Done when: excluded from analysis"),
    collectMore: t("완료 기준: 유효 표본 30개 이상", "Done when: 30+ valid values"),
    dropRedundant: t("완료 기준: 사용할 열 하나 결정", "Done when: one column chosen"),
    balanceGroups: t("완료 기준: 항목별 표본 차이 두 배 이내", "Done when: group sizes within 2×"),
    regression: t("완료 기준: 기울기와 신뢰구간, 잔차 정규성 확인", "Done when: slope, CI and residuals reviewed"),
    scatter: t("완료 기준: 산점도 검토 결과 기록", "Done when: scatter reviewed"),
    compareGroups: t("완료 기준: 차이가 나는 항목 쌍 확인", "Done when: differing pairs identified"),
    keepGroups: t("완료 기준: 표본을 늘린 뒤 재진단", "Done when: rerun with more data"),
    watchTrend: t("완료 기준: 변화 시점과 사유 기록", "Done when: change point and cause recorded"),
    useMedian: t("완료 기준: 보고서에 중앙값 병기", "Done when: median reported"),
    capacity: t("완료 기준: 방향별 P95 사용률과 목표 비교", "Done when: directional P95 vs target reviewed"),
    keepVersion: t("완료 기준: 기준 버전 번호 기록", "Done when: baseline version noted"),
    saveReport: t("완료 기준: 보고서 파일 보관", "Done when: report file kept"),
    rediagnose: t("완료 기준: 이전 점수와 비교 기록", "Done when: scores compared"),
    monthly: t("완료 기준: 다음 달 비교 완료", "Done when: next month compared"),
  };
  return map[code] ?? "";
}
// Where a step can be carried out in the app.
export function destination(code: string): { page: string; method?: string } | null {
  if (["fixFormat", "reviewOutliers", "dropConstant", "dropRedundant"].includes(code)) return { page: "grid" };
  if (["fillMissing", "dedupe"].includes(code)) return { page: "prep" };
  if (code === "regression" || code === "scatter") return { page: "analysis", method: "regression" };
  if (code === "compareGroups") return { page: "analysis", method: "anova" };
  if (code === "capacity") return { page: "analysis", method: "capacity" };
  if (code === "useMedian") return { page: "analysis", method: "summary" };
  return null;
}

/* Reproduction scripts. Display only: the app computed with its approved engine. */
const lit = (name: string) => JSON.stringify(name);
export function rScript(d: Diagnosis, cols: string[], file: string, t: T) {
  const out = [
    t(`# Data Studio 진단 재현 스크립트 · 작업표 v${d.rev}`, `# Data Studio review reproduction · revision v${d.rev}`),
    t(`# 앱은 승인된 ${d.engine} 엔진으로 계산했습니다. 내보낸 CSV로 RStudio에서 같은 계산을 재현할 때 사용하세요.`, `# Computed by the approved ${d.engine} engine. Use with the exported CSV to reproduce in RStudio.`),
    t("# 숫자 변환 규칙(쉼표·단위 등)은 앱과 다를 수 있습니다.", "# Number parsing (commas, units) may differ from the app."),
    `df <- read.csv(${lit(file)}, check.names = FALSE, fileEncoding = "UTF-8-BOM", colClasses = "character")`,
    `num <- function(v) suppressWarnings(as.numeric(gsub(",", "", v)))`,
    "",
    t("# 자료 품질", "# Data quality"),
    `colSums(is.na(df) | trimws(as.matrix(df)) == "")`,
    `sum(duplicated(df))`,
  ];
  for (const run of d.runs) {
    const [x, y] = (run.columns ?? []).map((i) => lit(cols[i] ?? ""));
    if (run.method === "summary") {
      out.push("", `x <- num(df[[${x}]])`, `summary(x); sd(x, na.rm = TRUE); quantile(x, 0.95, na.rm = TRUE)`);
      out.push(`boxplot.stats(x[!is.na(x)])$out`);
    } else if (run.method === "screen") {
      const pick = [...new Set((run.pairs ?? []).flatMap((p) => [p.x, p.y]))].map((i) => lit(cols[i] ?? ""));
      out.push("", t("# 숫자 열 상관 선별 (피어슨·스피어먼)", "# Correlation screen (Pearson, Spearman)"));
      out.push(`m <- sapply(df[c(${pick.join(", ")})], num)`);
      out.push(`cor(m, use = "pairwise.complete.obs"); cor(m, method = "spearman", use = "pairwise.complete.obs")`);
    } else if (run.method === "correlation") {
      out.push("", `cor.test(num(df[[${x}]]), num(df[[${y}]]))`);
    } else if (run.method === "regression") {
      out.push("", `summary(lm(num(df[[${y}]]) ~ num(df[[${x}]])))`);
    } else if (run.method === "anova") {
      out.push("", `summary(aov(num(df[[${x}]]) ~ factor(df[[${y}]])))`);
    } else if (run.method === "trend" && run.early) {
      out.push("", t("# 관찰한 날짜를 절반으로 나눈 평균 비교", "# Mean of the earlier and later half of observed dates"));
      out.push(`late <- as.Date(substr(df[[${y}]], 1, 10)) > as.Date(${lit(run.early.end)})`);
      out.push(`tapply(num(df[[${x}]]), late, mean, na.rm = TRUE)`);
    }
  }
  return out.join("\n");
}
export function pyScript(d: Diagnosis, cols: string[], file: string, t: T) {
  const out = [
    t(`# Data Studio 진단 재현 스크립트 · 작업표 v${d.rev}`, `# Data Studio review reproduction · revision v${d.rev}`),
    t(`# 앱은 승인된 ${d.engine} 엔진으로 계산했습니다. 내보낸 CSV로 같은 계산을 재현할 때 사용하세요.`, `# Computed by the approved ${d.engine} engine. Use with the exported CSV to reproduce.`),
    "import pandas as pd",
    "from scipy import stats",
    `df = pd.read_csv(${lit(file)}, encoding="utf-8-sig", dtype=str, keep_default_na=False)`,
    `num = lambda c: pd.to_numeric(df[c].str.replace(",", ""), errors="coerce")`,
    "",
    `(df.apply(lambda s: s.str.strip() == "")).sum()`,
    `df.duplicated().sum()`,
  ];
  for (const run of d.runs) {
    const [x, y] = (run.columns ?? []).map((i) => lit(cols[i] ?? ""));
    if (run.method === "summary") {
      out.push("", `x = num(${x}).dropna()`, `x.describe(percentiles=[.25, .5, .75, .95])`);
    } else if (run.method === "screen") {
      const pick = [...new Set((run.pairs ?? []).flatMap((p) => [p.x, p.y]))].map((i) => lit(cols[i] ?? ""));
      out.push("", `m = pd.DataFrame({c: num(c) for c in [${pick.join(", ")}]})`, `m.corr(), m.corr(method="spearman")`);
    } else if (run.method === "correlation") {
      out.push("", `pair = pd.DataFrame({"x": num(${x}), "y": num(${y})}).dropna()`, `stats.pearsonr(pair.x, pair.y)`);
    } else if (run.method === "regression") {
      out.push("", `pair = pd.DataFrame({"x": num(${x}), "y": num(${y})}).dropna()`, `stats.linregress(pair.x, pair.y)`);
    } else if (run.method === "anova") {
      out.push("", `g = pd.DataFrame({"v": num(${x}), "g": df[${y}].str.strip()}).dropna().query("g != ''")`);
      out.push(`stats.f_oneway(*[s.v for _, s in g.groupby("g")])`);
    } else if (run.method === "trend" && run.early) {
      out.push("", `late = pd.to_datetime(df[${y}].str[:10], errors="coerce") > pd.Timestamp(${lit(run.early.end)})`);
      out.push(`num(${x}).groupby(late).mean()`);
    }
  }
  return out.join("\n");
}

/* Console transcript of what was actually computed. */
export type Entry = { command: string; source: string; lines: string[]; run: number };
function table(header: string[], values: string[]) {
  const width = header.map((h, i) => Math.max(h.length, values[i].length) + 2);
  const pad = (s: string, w: number) => " ".repeat(Math.max(0, w - s.length)) + s;
  return [header.map((h, i) => pad(h, width[i])).join(""), values.map((v, i) => pad(v, width[i])).join("")];
}
export function transcript(d: Diagnosis, cols: string[], t: T): Entry[] {
  return d.runs.map((run, index) => {
    const [x, y] = (run.columns ?? []).map((i) => cols[i] ?? "");
    const source = run.version ? `${run.engine} ${run.version}` : t("Data Studio 내부 계산", "Data Studio internal");
    const m = run.metrics ?? {};
    const meta = run.n != null ? t(`n = ${run.n} · 제외 ${run.excluded}`, `n = ${run.n} · excluded ${run.excluded}`) : "";
    if (run.method === "summary")
      return {
        run: index, source,
        command: `summary(df[[${lit(x)}]])`,
        lines: [
          ...table(["Min.", "1st Qu.", "Median", "Mean", "3rd Qu.", "Max.", "SD", "P95"],
            [m.min, m.q1, m.median, m.mean, m.q3, m.max, m.sd, m.p95].map((v) => fmt(v ?? null))),
          meta + ` · 95% CI ${fmt(m.low ?? null)} ~ ${fmt(m.high ?? null)}`,
        ],
      };
    if (run.method === "correlation")
      return {
        run: index, source,
        command: `cor.test(df[[${lit(x)}]], df[[${lit(y)}]])`,
        lines: [
          `t = ${fmt(m.t ?? null, 3)}, df = ${fmt(m.df ?? null, 0)}, p-value ${pValue(m.p)}`,
          `95 percent confidence interval: ${fmt(m.low ?? null, 4)} ${fmt(m.high ?? null, 4)}`,
          `cor ${fmt(m.r ?? null, 4)}`,
          meta,
        ],
      };
    if (run.method === "anova")
      return {
        run: index, source,
        command: `summary(aov(df[[${lit(x)}]] ~ factor(df[[${lit(y)}]])))`,
        lines: [
          `F(${fmt(m.df ?? null, 0)}, ${fmt(m.df2 ?? null, 0)}) = ${fmt(m.f ?? null, 3)}, Pr(>F) ${pValue(m.p)}, eta² ${fmt(m.eta ?? null, 4)}`,
          ...(run.points ?? []).map(([g, mean]) => `  ${String(g)}: mean ${fmt(Number(mean))} · n ${(run.counts ?? []).find(([k]) => k === g)?.[1] ?? "—"}`),
          meta,
        ],
      };
    if (run.method === "regression")
      return {
        run: index, source,
        command: `lm(df[[${lit(y)}]] ~ df[[${lit(x)}]])`,
        lines: [
          `slope ${fmt(m.slope ?? null, 4)} · 95% CI ${fmt(m.low ?? null, 4)} ~ ${fmt(m.high ?? null, 4)} · intercept ${fmt(m.intercept ?? null, 4)}`,
          `R² ${fmt(m.r2 ?? null, 4)} · t ${fmt(m.t ?? null, 3)} · p ${pValue(m.p)}`,
          meta,
        ],
      };
    if (run.method === "screen")
      return {
        run: index, source,
        command: t("cor(m) · cor(m, method = \"spearman\")  # 숫자 열 쌍 선별", "cor(m) · cor(m, method = \"spearman\")  # pair screen"),
        lines: (run.pairs ?? []).map((p) => `  ${cols[p.x]} ~ ${cols[p.y]}   r ${fmt(p.r, 3)}   rho ${fmt(p.rho, 3)}   n ${p.n}`),
      };
    if (run.method === "trend" && run.early && run.late)
      return {
        run: index, source,
        command: `tapply(df[[${lit(x)}]], ${lit(y)} > ${lit(run.early.end)}, mean)`,
        lines: [
          `  ${run.early.start} ~ ${run.early.end}   mean ${fmt(run.early.mean)}   n ${run.early.n}`,
          `  ${run.late.start} ~ ${run.late.end}   mean ${fmt(run.late.mean)}   n ${run.late.n}`,
          t(`  변화율 ${pct(run.change)}`, `  change ${pct(run.change)}`),
        ],
      };
    return { run: index, source, command: run.method, lines: [] };
  });
}

/* Standalone report. Every value is escaped; the brief is labelled as model text. */
export const esc = (s: unknown) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export function reportHTML(d: Diagnosis, cols: string[], project: string, t: T, brief: Brief | null, lang: string, conclusion = "") {
  const sev = severityLabel(t), area = areaLabel(t), phases = phaseLabel(t), ded = deductionLabel(t);
  const findings = d.findings.map((f) => `<tr class="${f.severity}"><td><span class="tag">${esc(sev[f.severity])}</span></td><td>${esc(area[f.area] ?? f.area)}</td><td><b>${esc(findingTitle(f, cols, t))}</b><br><small>${esc(findingEvidence(f, t))}</small></td><td>${esc(solutionText(f.solution, cols, f, t))}</td></tr>`).join("");
  const plan = PHASES.map((p) => {
    const steps = d.plan.filter((s) => s.phase === p);
    if (!steps.length) return "";
    return `<section class="phase"><h3>${esc(phases[p][0])}</h3><p>${esc(phases[p][1])}</p><ol>${steps.map((s) => `<li>${esc(solutionText(s.code, cols, s, t))}<br><small>${esc(doneText(s.code, t))}</small></li>`).join("")}</ol></section>`;
  }).join("");
  const consoleText = transcript(d, cols, t).map((e) => `&gt; ${esc(e.command)}   # ${esc(e.source)}\n${e.lines.map(esc).join("\n")}`).join("\n\n");
  const ai = brief
    ? `<section class="brief"><h2>${esc(t("로컬 AI 요약", "Local AI brief"))}</h2><p><b>${esc(brief.meaning)}</b></p><p>${esc(brief.next)}</p><small>${esc(t("이 PC의 로컬 모델이 검증된 관찰 중 하나를 고르고 다음 점검을 문장으로 썼습니다. 수치는 포함하지 않으며 틀릴 수 있습니다.", "Written by the local model from verified observations. It contains no figures and may be wrong."))}</small></section>`
    : "";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(project)} · ${esc(t("진단 보고서", "Review report"))}</title>
<style>body{font:14px/1.6 "Malgun Gothic","Noto Sans CJK KR","Segoe UI",sans-serif;color:#1b2236;max-width:960px;margin:32px auto;padding:0 24px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px;border-bottom:1px solid #e3e7f0;padding-bottom:6px}h3{font-size:15px;margin:0}small{color:#5d687d}.meta{color:#5d687d}.score{display:flex;gap:24px;align-items:center;background:#f5f7ff;border:1px solid #dfe4ff;border-radius:12px;padding:16px 20px}.score b{font-size:36px;color:#4351d6}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #e9ecf3;padding:8px;vertical-align:top;text-align:left}.tag{font-size:12px;font-weight:700;border-radius:999px;padding:2px 8px;background:#eef0f5;white-space:nowrap}.critical .tag{background:#fde8e8;color:#a3261f}.warning .tag{background:#fff3dc;color:#8a5200}.info .tag{background:#e9edff;color:#3842b8}.good .tag{background:#e2f6ef;color:#0c6c55}.phase{border:1px solid #e3e7f0;border-radius:12px;padding:12px 16px;margin:10px 0;break-inside:avoid}.brief{background:#f3fbf8;border:1px solid #cfeee2;border-radius:12px;padding:4px 16px 12px}pre{background:#0f1422;color:#dfe6ff;border-radius:10px;padding:14px;font:12px/1.55 Consolas,"DejaVu Sans Mono",monospace;white-space:pre-wrap;word-break:break-all}\n.bz{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}.bz section{border:1px solid #e3e7f0;border-radius:12px;padding:10px 14px;break-inside:avoid}.bz h3{margin:0 0 6px}.bz .strength h3{color:#0c6c55}.bz .weakness h3{color:#a3261f}.bz .opportunity h3{color:#3842b8}.bz .risk h3{color:#8a5200}.bz li{margin:4px 0}.headline{font-size:16px;font-weight:700;background:#f5f7ff;border-left:4px solid #4351d6;padding:10px 14px;border-radius:8px}.actions td:first-child{white-space:nowrap;font-weight:700}@media print{body{margin:0;max-width:none}pre{background:#f4f6fa;color:#1b2236}}</style></head><body>
<h1>${esc(project)} · ${esc(t("데이터 진단 보고서", "Data review report"))}</h1>
<p class="meta">${esc(t(`작업표 v${d.rev} · ${fmt(d.rows)}행 · 계산 엔진 ${d.engine}`, `Revision v${d.rev} · ${fmt(d.rows)} rows · engine ${d.engine}`))}</p>
<div class="score"><b>${d.health.score}</b><div><strong>${esc(t("자료 준비 점수", "Data readiness"))} · ${esc(healthLabel(d.health.score, t))}</strong><br><small>${esc(d.health.deductions.map((x) => `${ded[x.code] ?? x.code} −${x.points}`).join(" · ") || t("감점 없음", "No deductions"))}</small><br><small>${esc(t("규칙 기반 점검 점수이며 통계적 검정이 아닙니다.", "A rule-based readiness score, not a statistical test."))}</small></div></div>
${conclusion}
${ai}
<h2>${esc(t("핵심 진단과 해결점", "Findings and solutions"))}</h2><table><thead><tr><th>${esc(t("수준", "Level"))}</th><th>${esc(t("영역", "Area"))}</th><th>${esc(t("진단과 근거", "Finding and evidence"))}</th><th>${esc(t("해결점", "Solution"))}</th></tr></thead><tbody>${findings}</tbody></table>
<h2>${esc(t("자료 정리·분석 단계", "Data and analysis steps"))}</h2>${plan}
<h2>${esc(t("계산 기록", "Computation log"))}</h2><pre>${consoleText}</pre>
<h2>${esc(t("R 재현 스크립트", "R reproduction script"))}</h2><pre>${esc(rScript(d, cols, "data.csv", t))}</pre>
</body></html>`;
}
