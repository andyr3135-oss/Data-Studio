import { ReportButton, ReportPreview } from "./ReportPreview";
import { SmartLink } from "./SmartLink";
import { ResultReadout } from "./Readout";
import { LineReview } from "./LineReview";
import { TrafficReview } from "./TrafficReview";
import rCode from "../../../engines/r/analyze.R?raw";
import pyCode from "../../../engines/python/analyze.py?raw";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Play,
  SlidersHorizontal,
  Lightbulb,
  ChartNoAxesCombined,
  Download,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import {
  methods,
  units,
  num,
  type Result,
  type Spec,
  type T,
  type Workspace,
} from "./lib";
const Chart = lazy(() => import("./Chart").then((m) => ({ default: m.Chart })));
type Props = {
  t: T;
  reporting: boolean;
  setReporting: (open: boolean) => void;
  analyzing: boolean;
  dark: boolean;
  w: Workspace;
  record: Result | null;
  start: (s: Spec, rev: number) => void;
  save: (fmt: string, id: number) => void;
  r: boolean;
  focus: number;
  suggestion?: Pick<Spec, "method" | "x" | "y">;
  go: (page: string) => void;
};
export function Analysis({
  t,
  dark,
  w,
  reporting,
  setReporting,
  analyzing,
  record,
  start,
  save,
  r,
  focus,
  suggestion,
  go,
}: Props) {
  const numeric = w.quality.columns
    .map((c, i) => (c.kind === "number" ? i : -1))
    .filter((i) => i >= 0);
  const map = w.network;
  const x =
    suggestion?.x ??
    (map
      ? focus === map.tx || focus === map.rx
        ? focus
        : map.rx >= 0
          ? map.rx
          : map.tx
      : numeric.includes(focus)
        ? focus
        : (numeric[0] ?? 0));
  const mappedUnit = (i: number) =>
    map && i === map.rx
      ? map.rxUnit
      : map && i === map.tx
        ? map.txUnit
        : undefined;
  const ti = w.quality.columns.findIndex((c) => c.kind === "date");
  const traffic =
    !!map || (map === undefined && /traffic|mbps|gbps|트래픽/i.test(w.cols[x]));
  const [spec, set] = useState<Spec>(
    (record?.revision === w.head ? record?.result.spec : undefined) ?? {
      method: suggestion?.method ?? (traffic ? "capacity" : "summary"),
      engine: r ? "R" : "Python",
      x,
      y: suggestion?.y ?? numeric.find((a) => a !== x) ?? 0,
      limit: 1000,
      target: 80,
      unit: mappedUnit(x) ?? (/gbps/i.test(w.cols[x]) ? "Gbps" : "Mbps"),
      time: map?.time ?? ti,
      mu: 0,
    },
  );
  const change = (v: Partial<Spec>) => set((old) => ({ ...old, ...v }));
  const m = spec.method,
    group = ["welch", "anova"].includes(m),
    second = group || ["regression", "correlation", "paired"].includes(m);
  const cols = w.quality.columns,
    chosen = cols[spec.x];
  const choose = (key: "x" | "y" | "time", title: string) => (
    <label>
      {title}
      <select
        value={spec[key]}
        onChange={(e) => {
          const index = Number(e.target.value);
          change(
            key === "x" && mappedUnit(index)
              ? { x: index, unit: mappedUnit(index) }
              : { [key]: index },
          );
        }}
      >
        {key === "time" && (
          <option value="-1">{t("행 순서", "Row order")}</option>
        )}
        {w.cols.map((name, i) => (
          <option
            key={i}
            value={i}
            disabled={
              key === "x" && m === "capacity" && !!map && !mappedUnit(i)
            }
          >
            {key === "x" && m === "capacity" && map
              ? i === map.rx
                ? t("수신 · ", "Inbound · ")
                : i === map.tx
                  ? t("송신 · ", "Outbound · ")
                  : ""
              : ""}
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (key: "limit" | "target" | "mu", title: string) => (
    <label>
      {title}
      <input
        required
        type="number"
        step="any"
        min={key === "mu" ? undefined : 0.000001}
        max={key === "target" ? 100 : undefined}
        value={Number.isNaN(spec[key]) ? "" : spec[key]}
        onChange={(e) => change({ [key]: e.target.valueAsNumber })}
      />
    </label>
  );
  const available = w.quality.count - chosen.missing - chosen.bad;
  const warnings = [
    m === "capacity" &&
      !w.trafficPatterns &&
      t(
        "이전 서버는 한 방향만 계산합니다. 양방향 비교와 추세 분석을 사용하려면 서버를 다시 실행하세요.",
        "This server only supports one direction. Restart it for traffic trends.",
      ),
    m === "capacity" &&
      w.trafficPatterns &&
      map &&
      map.rx >= 0 &&
      map.tx >= 0 &&
      t(
        "두 방향을 같은 회선 용량으로 비교합니다. 단위 변경은 선택한 방향에만 적용됩니다.",
        "Both directions use the same capacity. Unit changes affect the selected direction.",
      ),
    chosen.missing + chosen.bad > 0 &&
      t(
        "누락·비숫자 값은 분석에서 제외됩니다.",
        "Missing and invalid observations will be excluded.",
      ),
    available < 10 &&
      t(
        "표본이 적어 추정이 불안정할 수 있습니다.",
        "Small samples may be unreliable.",
      ),
    second &&
      spec.x === spec.y &&
      t("다른 열을 선택하세요.", "Select a different column."),
    group &&
      t(
        "각 그룹에 유효한 값이 최소 2개 필요합니다.",
        "Use at least two observations in each group.",
      ),
  ].filter(Boolean);
  return (
    <div className="analysisLayout">
      <form
        className="panel controls"
        onSubmit={(e) => {
          e.preventDefault();
          start(spec, w.head);
        }}
      >
        <h3>
          <SlidersHorizontal />
          {t("분석 설정", "Analysis setup")}
        </h3>
        <label>
          {t("무엇이 궁금하세요?", "What would you like to know?")}
          <select
            value={m}
            onChange={(e) => {
              const method = e.target.value;
              const grouped = ["welch", "anova"].includes(method);
              change({
                method,
                ...(method === "capacity" && map && !mappedUnit(spec.x)
                  ? { x, unit: mappedUnit(x), time: map.time }
                  : {}),
                y:
                  cols.findIndex(
                    (c, i) =>
                      i !== spec.x &&
                      (grouped
                        ? c.kind === "category" || c.kind === "text"
                        : c.kind === "number"),
                  ) >= 0
                    ? cols.findIndex(
                        (c, i) =>
                          i !== spec.x &&
                          (grouped
                            ? c.kind === "category" || c.kind === "text"
                            : c.kind === "number"),
                      )
                    : spec.x === 0
                      ? 1
                      : 0,
              });
            }}
          >
            {Object.entries(methods(t)).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {choose(
          "x",
          m === "regression"
            ? t("설명 변수 X", "Predictor X")
            : m === "paired"
              ? t("전 · X", "Before · X")
              : t("측정값", "Measurement"),
        )}
        {second &&
          choose(
            "y",
            group
              ? t("그룹 구분", "Group column")
              : m === "paired"
                ? t("후 · Y", "After · Y")
                : t("비교 변수 Y", "Response Y"),
          )}
        {m === "onesample" && input("mu", t("기준 평균", "Reference mean"))}
        {m === "capacity" && (
          <>
            {choose("time", t("측정 시각", "Time"))}
            <label>
              {t("입력 단위", "Input unit")}
              <select
                value={spec.unit}
                onChange={(e) => change({ unit: e.target.value })}
              >
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <div className="twocol">
              {input("limit", t("회선 용량 (Mbps)", "Link (Mbps)"))}
              {input("target", t("목표 사용률 (%)", "Target (%)"))}
            </div>
          </>
        )}
        <fieldset>
          <legend>{t("계산 엔진", "Engine")}</legend>
          <div className="seg">
            {["R", "Python"].map((k) => (
              <button
                key={k}
                type="button"
                disabled={k === "R" && !r}
                className={spec.engine === k ? "on" : ""}
                onClick={() => change({ engine: k })}
              >
                {k}
              </button>
            ))}
          </div>
        </fieldset>
        {!r && <small>Rscript {t("미설치", "not found")}</small>}
        {warnings.map((v, i) => (
          <small key={i}>{v}</small>
        ))}
        <button
          className="primary large"
          disabled={second && (!cols[spec.y] || spec.x === spec.y)}
        >
          <Play />
          {t("분석 실행", "Run analysis")}
        </button>
        <small>
          {t(
            "현재 작업표 전체를 분석합니다. 검색과 정렬은 화면에만 적용됩니다.",
            "Uses the full current table. Search and sort affect the view only.",
          )}
        </small>
      </form>
      {record ? (
        <ResultView
          {...{ w, t, dark, record, save, reporting, setReporting, analyzing }}
          current={w.head}
          changed={Object.keys(spec).some(
            (k) =>
              spec[k as keyof Spec] !== record.result.spec[k as keyof Spec],
          )}
          rerun={() => start(record.result.spec, record.revision)}
        />
      ) : (
        <div className="panel ready">
          <div className="articon">
            <ChartNoAxesCombined />
          </div>
          <h2>{methods(t)[m]}</h2>
          <p>
            {m === "capacity"
              ? t(
                  "회선 용량과 목표 사용률을 확인하세요. 네트워크 자료의 수신과 송신을 연결하면 피크와 시간대별 부하를 비교할 수 있습니다.",
                  "Check capacity and target utilization. Map both directions to compare peaks and hourly loads.",
                )
              : t(
                  "왼쪽에서 분석 목적과 열을 선택하고 실행하세요. 원본은 그대로 보존됩니다.",
                  "Choose a goal and column, then run. Your source stays intact.",
                )}
          </p>
          <div className="suggest">
            <Lightbulb />
            <span>
              {traffic
                ? t(
                    "트래픽 열을 감지해 회선 용량 점검을 추천합니다.",
                    "Traffic column detected. Try capacity planning.",
                  )
                : t(
                    "처음에는 기술통계로 분포와 범위를 확인하세요.",
                    "Start with the summary to understand spread and range.",
                  )}
            </span>
          </div>
          <button onClick={() => go("grid")}>
            {t("데이터 다시 보기", "Review data")}
            <ArrowRight />
          </button>
        </div>
      )}
    </div>
  );
}

function ResultView({
  w,
  t,
  dark,
  record,
  save,
  current,
  changed,
  rerun,
  reporting,
  setReporting,
  analyzing,
}: Pick<Props, "w" | "reporting" | "setReporting" | "analyzing"> & {
  t: T;
  dark: boolean;
  record: Result;
  save: Props["save"];
  current: number;
  changed: boolean;
  rerun: () => void;
}) {
  const a = record.result,
    s = a.spec,
    m = s.method,
    b = a.metrics;
  const n = (k: string) => num(b[k]);
  const [expert, set] = useState(false);
  const resultHeader = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const header = resultHeader.current;
    if (!header) return;
    const bounds = header.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight)
      header.scrollIntoView({ block: "start" });
  }, [record.id]);
  const labels: Record<string, string> = {
    mean: t("평균", "Mean"),
    median: t("중앙값", "Median"),
    sd: t("표준편차", "Sample SD"),
    min: t("최솟값", "Minimum"),
    max: t("최댓값", "Maximum"),
    range: t("범위", "Range"),
    variance: t("표본분산", "Variance"),
    q1: "Q1",
    q3: "Q3",
    p95: "P95",
    low: t("95% 신뢰구간 하한", "95% CI lower"),
    high: t("95% 신뢰구간 상한", "95% CI upper"),
    p: "p-value",
    t: "t",
    df: t("자유도", "df"),
    df2: t("오차 자유도", "Residual df"),
    eta: "η²",
    normal: "Shapiro–Wilk p",
    delta: t("평균 차이", "Mean difference"),
    r: "Pearson r",
    slope: t("기울기", "Slope"),
    intercept: t("절편", "Intercept"),
    r2: "R²",
    f: "F",
    aboveTarget: t("목표 초과 표본", "Above target"),
    peak: t("최대 Mbps", "Peak Mbps"),
    p90: "P90",
    p99: "P99",
    avgUse: t("평균 사용률 %", "Mean use %"),
    peakUse: t("최대 사용률 %", "Peak use %"),
    above: t("용량 초과 표본", "Over capacity"),
    need: t("목표 용량 Mbps", "Target Mbps"),
    headroom: t("최소 여유 Mbps", "Min spare Mbps"),
  };
  const text: Record<string, string> = {
    summary: t(
      "평균은 " +
        n("mean") +
        ", 중앙값은 " +
        n("median") +
        "입니다. 관측 범위는 " +
        n("min") +
        " ~ " +
        n("max") +
        "입니다.",
      "Mean " +
        n("mean") +
        ", median " +
        n("median") +
        ". Observed range " +
        n("min") +
        " to " +
        n("max") +
        ".",
    ),
    correlation: t(
      "피어슨 상관계수는 " +
        n("r") +
        "입니다. 두 변수의 선형 관계이며 인과관계를 뜻하지 않습니다.",
      "Pearson r = " +
        n("r") +
        ". Linear association does not imply causation.",
    ),
    regression: t(
      "X가 1 증가할 때 예측 Y의 변화는 " +
        n("slope") +
        "입니다. 인과효과로 해석할 수 없습니다.",
      "A unit increase in X corresponds to " +
        n("slope") +
        " in fitted Y. This is not a causal effect.",
    ),
    capacity: t(
      "95백분위 전송률은 " +
        n("p95") +
        " Mbps입니다. 이 수준을 사용률 " +
        s.target +
        "%로 유지하려면 약 " +
        n("need") +
        " Mbps가 필요합니다.",
      "P95 is " +
        n("p95") +
        " Mbps. At " +
        s.target +
        "% utilization this implies about " +
        n("need") +
        " Mbps.",
    ),
    anova: t(
      "집단 구분이 설명하는 표본 변동의 비율은 " +
        num((b.eta ?? 0) * 100) +
        "%입니다. 어떤 집단끼리 다른지는 사후 검정이 필요합니다.",
      "Group membership accounts for " +
        num((b.eta ?? 0) * 100) +
        "% of sample variation. Pairwise differences require follow-up tests.",
    ),
  };
  const difference =
    m === "paired"
      ? t("전 − 후", "Before − after")
      : m === "welch"
        ? a.counts.map((c) => c[0]).join(" − ")
        : t("표본 평균 − 기준값", "Mean − reference");
  const warn: Record<string, string> = {
    small: t(
      "표본이 작아 추정 불확실성이 큽니다.",
      "Small sample. Interpret cautiously.",
    ),
    excluded: t(
      "결측 또는 부적합한 행을 제외했습니다.",
      "Incomplete or invalid rows excluded.",
    ),
    invalidNumbers: t(
      "숫자가 아닌 값이 있습니다.",
      "Non-numeric inputs detected.",
    ),
    peerInvalid: t(
      "반대 방향에 유효한 표본이 부족하거나 음수가 있어 비교에서 제외했습니다.",
      "Other direction omitted due to negative values or too few samples.",
    ),
    spacing: t(
      "시간 간격 또는 순서를 확인하세요. 표본은 시간 가중되지 않았습니다.",
      "Irregular or invalid time intervals. Samples are not time-weighted.",
    ),
    variance: t(
      "집단 간 분산 차이가 큽니다.",
      "Group variances differ substantially.",
    ),
    balance: t("집단 크기가 불균형합니다.", "Group sizes are unbalanced."),
    normality: t("정규성 검정을 확인하세요.", "Review the normality test."),
    sampled: t(
      "그래프만 축소 표본을 표시합니다.",
      "Only the chart is downsampled.",
    ),
  };
  const picks: Record<string, string[]> = {
    summary: ["mean", "median", "sd", "p95"],
    capacity: ["peak", "p95", "peakUse", "above"],
    correlation: ["r", "p", "low", "high"],
    regression: ["slope", "intercept", "r2", "p"],
    anova: ["f", "p", "eta", "df"],
  };
  const axis =
    m === "summary"
      ? t("구간 하한 × 빈도", "Bin start × frequency")
      : m === "capacity"
        ? t(
            "측정 순서 × Mbps · 주황선은 회선 용량",
            "Sample order × Mbps · orange line is capacity",
          )
        : a.counts.length
          ? t("그룹별 평균", "Group means")
          : a.variables.join(" × ");
  const warning =
    current !== record.revision
      ? t(
          "이전 데이터 버전으로 계산한 결과입니다.",
          "Calculated on an earlier revision.",
        )
      : changed
        ? t(
            "설정이 바뀌었습니다. 결과와 보고서는 이전 실행 기준입니다. 변경 사항을 반영하려면 분석을 다시 실행하세요.",
            "Settings changed. Results and reports use the last run. Rerun to apply changes.",
          )
        : undefined;
  const explanation =
    text[m] ??
    difference +
      " = " +
      n("delta") +
      " · 95% CI [" +
      n("low") +
      ", " +
      n("high") +
      "]";
  const metadata = (
    <p className="meta">
      {a.variables.join(" · ")}　/　n = {a.n} · {t("제외", "Excluded")}{" "}
      {a.excluded}　/　{a.engine} {a.version} · v{record.revision} · #
      {record.id}
    </p>
  );
  const issues = a.issues.filter((i) => !(a.traffic && i === "sampled"));
  return (
    <section className="panel result">
      <div className="row between wrap resultHeader" ref={resultHeader}>
        <h3>{methods(t)[m]}</h3>
        <div className="row wrap">
          <div className="seg">
            <button className={!expert ? "on" : ""} onClick={() => set(false)}>
              {t("요약", "Summary")}
            </button>
            <button className={expert ? "on" : ""} onClick={() => set(true)}>
              {t("전문가", "Expert")}
            </button>
          </div>
          <SmartLink
            t={t}
            source={{ kind: "result", record }}
            disabled={analyzing}
          />
          <ReportButton
            t={t}
            disabled={analyzing}
            open={() => setReporting(true)}
          />
        </div>
      </div>
      {metadata}
      {warning && <p className="warn">{warning}</p>}
      <p className="explain">{explanation}</p>
      <ResultReadout {...{ w, t, record }} />
      {b.delta != null && b.low != null && b.high != null && (
        <p className="note">
          {b.low <= 0 && b.high >= 0
            ? t(
                "평균 차이의 신뢰구간이 0을 포함합니다. 실제 차이가 없다고 단정할 수는 없습니다.",
                "The interval includes zero. This does not establish equivalence.",
              )
            : t(
                "평균 차이의 신뢰구간이 0을 포함하지 않습니다. 실제 업무상 의미가 있는 차이인지 확인하세요.",
                "The interval excludes zero. Consider whether the size of this difference matters in practice.",
              )}
        </p>
      )}
      {m === "capacity" && (
        <p className="note">
          {t("입력 용량 ", "Link ")}
          {s.limit} Mbps · {t("최대 사용 시 여유 ", "Peak headroom ")}
          {n("headroom")} Mbps ·{" "}
          {t("목표 사용률 초과 표본 ", "Samples above target ")}
          {n("aboveTarget")} / {a.n}
        </p>
      )}
      <div className="strip">
        {(picks[m] ?? ["delta", "t", "df", "p"]).map((k) => (
          <div key={k}>
            <small>{labels[k]}</small>
            <strong>{n(k)}</strong>
          </div>
        ))}
      </div>
      {!expert && (
        <>
          <div className="axis">
            {a.traffic
              ? t(
                  "측정 순서 × Mbps · 주황선은 목표",
                  "Sample order × Mbps · orange line is target",
                )
              : axis}
          </div>
          <Suspense fallback={<div className="skeleton" />}>
            <Chart record={record} dark={dark} t={t} />
          </Suspense>
        </>
      )}
      {m === "capacity" ? (
        <LineReview
          key={`review-${record.id}`}
          {...{ t, record, warning, analyzing }}
          open={reporting}
          onOpen={setReporting}
        />
      ) : (
        reporting && (
          <ReportPreview
            t={t}
            close={() => setReporting(false)}
            source={{ kind: "result", record }}
            title={methods(t)[m]}
            filename={"analysis-" + record.id + ".html"}
            warning={warning}
            hint={t(
              "변수명과 통계량이 포함됩니다. 공유 전에 열 이름과 집단명을 확인하세요.",
              "Includes variables and statistics. Review column and group names before sharing.",
            )}
          >
            <article className="reviewBody">
              {metadata}
              {m === "onesample" && (
                <p>
                  {t("기준 평균", "Reference mean")} · {num(s.mu)}
                </p>
              )}
              <p>{explanation}</p>
              {issues
                .filter((i) => i !== "sampled")
                .map((i) => (
                  <p key={i} className="warn">
                    {warn[i]}
                  </p>
                ))}
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th>{t("통계량", "Statistic")}</th>
                      <th>{t("값", "Value")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(b).map(([key, value]) => (
                      <tr key={key}>
                        <td>{labels[key] ?? key}</td>
                        <td>{num(value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </ReportPreview>
        )
      )}
      {a.traffic && (
        <TrafficReview
          key={`traffic-${record.id}`}
          data={a.traffic}
          primary={a.variables[0]}
          t={t}
        />
      )}
      {issues.map((i) => (
        <div className="warn" key={i}>
          <TriangleAlert />
          {warn[i]}
        </div>
      ))}
      <p className="note">
        {m === "capacity"
          ? t(
              "필요 용량은 선택한 방향의 P95 ÷ 목표 사용률입니다. 동일 간격을 가정하며 순간 피크와 성장 여유는 별도로 검토하세요.",
              "Capacity = P95 / target ratio. Check bursts and growth separately. Assumes equally spaced rates for one direction.",
            )
          : m === "summary"
            ? t(
                "빈도와 평균을 함께 보고 중앙값과 차이가 크면 극단값을 확인하세요.",
                "Compare the distribution and median to check for extreme values.",
              )
            : t(
                "p값과 함께 차이의 크기와 불확실성을 확인하세요. 표본의 독립성과 분석 가정은 자동으로 보장되지 않습니다.",
                "Consider effect size and uncertainty alongside p. Independence and model assumptions require review.",
              )}
      </p>
      {expert && (
        <>
          <table>
            <tbody>
              {Object.entries(b).map(([k, v]) => (
                <tr key={k}>
                  <td>{labels[k]}</td>
                  <td>{v == null ? "—" : v.toPrecision(10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            {m === "welch"
              ? t(
                  "집단 순서는 첫 등장 순입니다. 정규성 p값은 첫 그룹 기준입니다.",
                  "Groups follow first appearance. Normality p is for the first group.",
                )
              : m === "anova" || m === "regression"
                ? t(
                    "잔차의 정규성·등분산성을 확인하세요.",
                    "Check normality and equal variance of residuals.",
                  )
                : t(
                    "연속형 측정, 표본 설계 및 이상값 영향을 확인하세요.",
                    "Review scale, sampling and extreme values.",
                  )}
          </p>
          <pre>
            {JSON.stringify(
              { library: a.library, groups: a.counts, ...s },
              null,
              2,
            )}
          </pre>
          <details>
            <summary>
              {t("현재 엔진 코드 보기", "View current engine source")}
            </summary>
            <pre>{a.engine === "R" ? rCode : pyCode}</pre>
          </details>
        </>
      )}
      <div className="row wrap">
        <button onClick={rerun}>
          <RotateCcw />
          {t("동일 조건 재실행", "Reproduce")}
        </button>
        {["xlsx", "csv"].map((f) => (
          <button key={f} onClick={() => save(f, record.id)}>
            <Download />
            {f.toUpperCase()}
          </button>
        ))}
      </div>
    </section>
  );
}
