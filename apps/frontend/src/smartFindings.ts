import { formatUsage, num, type T, type Workspace } from "./lib.ts";
import { identifier, resultReading } from "./readoutText.ts";
import { initialAssumptions, reviewCapacity } from "./capacityReview.ts";
import { decisionLabel } from "./monthly.ts";
import type { Source } from "./SmartLink";

type Segment = { start: string; end: string; mean: number; n: number };
export type Scan = {
  rev: number;
  column: number;
  period: { column: number; early: Segment; late: Segment } | null;
  group: {
    column: number;
    groups: { name: string; n: number; mean: number }[];
  } | null;
  relations: { column: number; n: number; r: number }[];
};
export type Finding = {
  title: string;
  text: string;
  evidence: [string, string][];
  check: string;
  signal?: string;
  attention?: boolean;
};

export const measures = (w: Workspace) =>
  w.quality.columns.flatMap((c, i) =>
    c.kind === "number" &&
    c.distribution &&
    c.mean != null &&
    !identifier(c.name)
      ? [i]
      : [],
  );
const direction = (r: number) =>
  Math.abs(r) < 0.3 ? "weak" : r > 0 ? "positive" : "negative";
const meanSignal = (avg: number, med: number) =>
  avg > med ? "higher" : avg < med ? "lower" : "equal";

export function tableFindings(
  t: T,
  w: Workspace,
  index: number,
  scan?: Scan,
): Finding[] {
  const q = w.quality,
    col = q.columns[index],
    d = col?.distribution;
  const bad = q.columns.reduce((a, c) => a + c.bad, 0);
  const dirty = !!(q.missing || q.duplicates || bad);
  const issues = q.columns.filter((c) => c.bad || c.missing);
  const quality: Finding = {
    title: t("자료 품질", "Data quality"),
    text: dirty
      ? t("원본과 대조할 항목이 있습니다.", "Some entries need a source check.")
      : t(
          "빈칸, 형식 오류와 중복 행이 없습니다.",
          "No blanks, format errors or duplicate rows were found.",
        ),
    evidence: [
      [t("빈칸", "Blanks"), num(q.missing)],
      [t("형식 오류", "Format errors"), num(bad)],
      [t("중복 행", "Repeated rows"), num(q.duplicates)],
    ],
    check: dirty
      ? (issues.length
          ? t("확인할 열", "Review columns") +
            " · " +
            issues
              .slice(0, 4)
              .map((c) => c.name)
              .join(", ") +
            ". "
          : "") +
        t(
          "중복 기록이 같은 거래인지 확인한 뒤 정리하세요.",
          "Check whether identical rows are separate events before removing any.",
        )
      : t(
          "측정 단위와 수집 범위도 원본과 비교하세요.",
          "Also compare units and coverage with the original.",
        ),
    signal: dirty ? "quality" : "clean",
    attention: dirty,
  };
  if (!d || col.mean == null) return [quality];
  const n = q.count - col.bad - col.missing;
  const findings: Finding[] = [];
  const unit = w.network
    ? index === w.network.rx
      ? w.network.rxUnit
      : index === w.network.tx
        ? w.network.txUnit
        : ""
    : "";
  const value = (x: number) => num(x) + (unit ? " " + unit : "");
  if (scan?.period) {
    const { early, late, column } = scan.period;
    const delta = late.mean - early.mean;
    const diff =
      early.mean > 0 &&
      late.mean >= 0 &&
      Number.isFinite((delta / early.mean) * 100)
        ? formatDelta((100 * delta) / early.mean) + "%"
        : formatDelta(delta) + (unit ? " " + unit : "");
    const show = (s: Segment): [string, string] => [
      s.start + " – " + s.end,
      value(s.mean) + " · n=" + num(s.n),
    ];
    findings.push({
      title: t("기간별 변화", "Change over time"),
      text: t(
        `${col.name}의 후반 평균은 전반 대비 ${diff}입니다.`,
        `${col.name} · change in mean from earlier to later dates is ${diff}.`,
      ),
      signal: delta > 0 ? "rise" : delta < 0 ? "fall" : "stable",
      evidence: [show(early), show(late)],
      check: t(
        `‘${w.cols[column]}’의 관측일을 둘로 나눠 행별 평균을 비교했습니다. 측정 횟수나 요일 구성이 달랐는지 확인하세요.`,
        `Split observed dates in “${w.cols[column]}” into two groups and compared row means. Check sampling frequency and weekday mix.`,
      ),
    });
  }
  if (scan?.group) {
    const { groups, column } = scan.group,
      first = groups[0],
      last = groups.at(-1)!;
    findings.push({
      title: t("항목별 비교", "Category comparison") + " · " + w.cols[column],
      text:
        first.mean === last.mean
          ? t(
              "모든 항목의 표본 평균이 같습니다.",
              "All categories have the same sample mean.",
            )
          : t(
              `평균이 가장 높은 항목은 ‘${first.name}’입니다. 최저 평균과의 차이는 ${value(first.mean - last.mean)}입니다.`,
              `“${first.name}” has the highest mean. The gap to the lowest is ${value(first.mean - last.mean)}.`,
            ),
      signal: first.mean === last.mean ? undefined : "groups",
      evidence: groups.map((g) => [g.name, value(g.mean) + " · n=" + num(g.n)]),
      check: t(
        "표본 수와 집계 기간을 맞춰 비교하세요. 평균 차이만으로 원인을 알 수 없습니다.",
        "Compare like periods and sample sizes. A gap alone does not explain why.",
      ),
    });
  }
  if (scan?.relations.length) {
    const strongest = scan.relations[0];
    findings.push({
      title: t("함께 변하는 지표", "Related measures"),
      text: t(
        `‘${col.name}’과 비교한 ${scan.relations.length}개 열 중 ‘${w.cols[strongest.column]}’의 피어슨 상관계수 절댓값이 가장 큽니다.`,
        `Among ${scan.relations.length} measures, “${w.cols[strongest.column]}” has the largest absolute Pearson correlation with “${col.name}”.`,
      ),
      signal: direction(strongest.r),
      evidence: scan.relations.map((r) => [
        w.cols[r.column],
        "r = " + num(r.r) + " · n=" + num(r.n),
      ]),
      check: t(
        "두 값이 모두 있는 행을 비교했습니다. 상관관계로 원인을 단정할 수 없습니다. 산점도에서 극단값의 영향을 확인하세요.",
        "Uses complete pairs. Correlation does not establish cause. Check the scatter plot for influential values.",
      ),
    });
  }
  if (w.network && q.hours) {
    const hours = q.hours;
    const lines: [string, string][] = [];
    for (const k of ["rx", "tx"] as const) {
      const list = hours[k];
      if (!list?.length) continue;
      const max = Math.max(...list);
      if (list.indexOf(max) !== list.lastIndexOf(max)) continue;
      lines.push([
        k === "rx" ? t("수신", "Inbound") : t("송신", "Outbound"),
        String(list.indexOf(max)).padStart(2, "0") +
          ":00 · " +
          num(max) +
          " " +
          (k === "rx" ? w.network.rxUnit : w.network.txUnit),
      ]);
    }
    if (lines.length)
      findings.unshift({
        title: t("부하가 집중된 시간대", "Highest hourly means"),
        signal: "traffic",
        text: t(
          `온전하게 측정된 ${hours.days}일의 시간대별 평균을 비교했습니다.`,
          `Compared hourly means over ${hours.days} complete days.`,
        ),
        evidence: lines,
        check: t(
          "예약 전송 일정과 해당 시간대의 지연 기록을 대조하세요.",
          "Compare scheduled transfers and latency logs at these hours.",
        ),
      });
  }
  const watch = !!col.outliers || n < 10;
  const distribution: Finding = {
    title: t("값의 분포", "Distribution") + " · " + col.name,
    text:
      d.min === d.max
        ? t("유효한 값이 모두 같습니다.", "All valid values are equal.")
        : t(
            `유효한 ${num(n)}개 값 중 이상치 후보가 ${num(col.outliers)}개입니다.`,
            `${num(col.outliers)} possible outliers among ${num(n)} valid readings.`,
          ),
    evidence: [
      [t("평균", "Mean"), value(col.mean)],
      [t("중앙값", "Median"), value(d.median)],
      [t("최솟값 ~ 최댓값", "Range"), value(d.min) + " – " + value(d.max)],
      ["P95", value(d.p95)],
    ],
    attention: watch,
    signal:
      n < 10
        ? "small"
        : col.outliers
          ? "outlier"
          : d.min === d.max
            ? "flat"
            : meanSignal(col.mean, d.median),
    check:
      n < 10
        ? t(
            "유효 표본이 적습니다. 추가 기간의 자료로 확인하세요.",
            "Verify this small sample with additional observations.",
          )
        : col.outliers
          ? t(
              "이상치 후보는 사분위 범위 기준입니다. 단위와 입력값을 확인하세요.",
              "Check units and entries for outliers flagged by the interquartile range.",
            )
          : t(
              "평균과 중앙값을 함께 보고 한쪽에 값이 몰렸는지 살펴보세요.",
              "Compare the mean and median and inspect how values cluster.",
            ),
  };
  if (watch) findings.unshift(distribution);
  else findings.push(distribution);
  if (dirty) findings.unshift(quality);
  else findings.push(quality);
  return findings;
}
function formatDelta(v: number) {
  return (v > 0 ? "+" : "") + num(v);
}

export function reportFindings(
  t: T,
  source: Extract<Source, { kind: "result" }>,
): Finding[] {
  const a = source.record.result,
    m = a.spec.method,
    b = a.metrics;
  const findings: Finding[] = [];
  const observation = (
    title: string,
    text: string,
    signal: string | undefined,
    evidence: [string, string][],
    check = resultReading(a, t),
    attention = false,
  ) => {
    findings.push({ title, text, signal, evidence, check, attention });
  };
  const uncertain =
    b.low != null && b.high != null && b.low <= 0 && b.high >= 0;
  const interval: [string, string][] = [
    [t("95% 신뢰구간", "95% interval"), num(b.low) + " – " + num(b.high)],
    ["p", num(b.p)],
  ];
  if (m === "capacity") {
    const p = source.plan ?? reviewCapacity(a, initialAssumptions);
    if (p) {
      const status = p.status === "verify" ? "check" : p.status;
      const descriptions = {
        check: t(
          "판단 전에 표본과 측정 조건을 확인하세요.",
          "Verify sampling before deciding.",
        ),
        hold: t(
          "관측 최대치가 목표 미만입니다.",
          "Observed peaks stayed below target.",
        ),
        upgrade: t(
          "상위 부하가 목표에 도달했습니다.",
          "Upper load reached the target.",
        ),
        plan: t(
          "성장 가정에 따르면 검토 기간 중 목표에 도달합니다.",
          "The growth scenario reaches target within the planning period.",
        ),
        peaks: t(
          "순간 최대치만 목표에 도달했습니다.",
          "Only peaks reached target.",
        ),
      };
      const evidence: [string, string][] = [
        [t("계약 속도", "Contract"), num(p.limit) + " Mbps"],
        [t("목표 사용률", "Target"), num(p.target) + "%"],
        [
          t("방향별 P95 중 최고 사용률", "Highest directional P95 utilization"),
          formatUsage(p.use, p.target) + "%",
        ],
        [t("최대 부하", "Peak"), num(p.peak) + " Mbps"],
      ];
      if (p.growth != null)
        evidence.push([
          t("성장 가정", "Growth scenario"),
          t(
            `연 ${num(p.growth)}% · ${p.months}개월 후`,
            `${num(p.growth)}% annually · after ${p.months} months`,
          ) +
            " " +
            num(p.projected) +
            " Mbps",
        ]);
      if (!p.limited)
        evidence.push([
          t("검토 용량", "Capacity to review"),
          num(p.recommended) + " Mbps",
        ]);
      observation(
        t("회선 용량 판단", "Capacity assessment"),
        descriptions[status],
        status,
        evidence,
        p.limited
          ? resultReading(a, t)
          : t(
              "실제 지연 기록과 대조하고 전송 시간을 조정한 뒤 다시 측정하세요. 성장 가정은 예측과 구분하세요.",
              "Compare latency logs and remeasure after staggering transfers. Growth inputs are scenarios.",
            ),
        p.limited,
      );
      const streams: [string, string][] = p.streams.map((s) => [
        s.key === "rx"
          ? t("수신", "Inbound")
          : s.key === "tx"
            ? t("송신", "Outbound")
            : a.variables[0],
        "P95 " +
          num(s.p95) +
          " Mbps · n=" +
          num(s.n) +
          (s.hours.length
            ? " · " + s.hours.map((h) => h + ":00").join(", ")
            : ""),
      ]);
      observation(
        t("방향별 근거", "Directional evidence"),
        p.repeated
          ? t(
              "여러 날 같은 시간대에 목표를 넘긴 기록이 있습니다.",
              "At least one hour exceeded target on multiple days.",
            )
          : t(
              "방향별 상위 부하를 따로 확인하세요.",
              "Inspect upper load by direction.",
            ),
        p.repeated ? "repeated" : undefined,
        streams,
        t(
          "수신과 송신을 더하지 않고 각 방향을 계약 속도와 비교합니다.",
          "Compare each direction with link capacity separately.",
        ),
      );
    }
  } else if (m === "summary") {
    observation(
      t("대표값과 분포", "Typical values and spread"),
      t(
        `평균은 ${num(b.mean)}, 중앙값은 ${num(b.median)}입니다.`,
        `Mean ${num(b.mean)}, median ${num(b.median)}.`,
      ),
      b.mean != null && b.median != null
        ? meanSignal(b.mean, b.median)
        : undefined,
      [
        [t("범위", "Range"), num(b.min) + " – " + num(b.max)],
        [t("표준편차", "Standard deviation"), num(b.sd)],
        ["P95", num(b.p95)],
      ],
    );
  } else if (m === "regression" || m === "correlation") {
    const corr = m === "correlation";
    const signal = uncertain
      ? "uncertain"
      : corr
        ? direction(b.r ?? 0)
        : !b.slope
          ? "weak"
          : b.slope > 0
            ? "positive"
            : "negative";
    observation(
      corr ? t("상관관계", "Association") : t("선형회귀", "Linear regression"),
      uncertain
        ? t(
            "신뢰구간에 0이 포함되어 방향이 불분명합니다.",
            "The interval includes zero. Direction is uncertain.",
          )
        : t(
            "관측된 두 변수의 관계로 인과관계를 단정할 수 없습니다.",
            "An observed association cannot establish cause.",
          ),
      signal,
      [
        [corr ? "Pearson r" : t("기울기", "Slope"), num(corr ? b.r : b.slope)],
        ...interval,
      ],
    );
  } else if (m === "anova") {
    observation(
      t("그룹 차이", "Group differences"),
      t(
        "전체 검정만으로 어느 그룹이 다른지 특정할 수 없습니다.",
        "The overall test does not identify which groups differ.",
      ),
      "anova",
      [
        ["F", num(b.f)],
        ["p", num(b.p)],
        ["η²", num(b.eta)],
      ],
    );
  } else {
    observation(
      t("평균 차이", "Mean difference"),
      uncertain
        ? t(
            "신뢰구간에 0이 포함됩니다. 두 평균이 같다는 뜻은 아닙니다.",
            "The interval includes zero. This does not establish equality.",
          )
        : t(
            "추정 차이의 크기와 방향을 확인하세요.",
            "Check the size and direction of the estimated difference.",
          ),
      b.low == null || b.high == null
        ? undefined
        : uncertain
          ? "uncertain"
          : "difference",
      [[t("차이", "Difference"), num(b.delta)], ...interval],
    );
  }
  const signal =
    a.excluded || a.issues.includes("invalidNumbers")
      ? "excluded"
      : a.n < 10 || a.issues.includes("small")
        ? "small"
        : undefined;
  const quality: Finding = {
    title: t("표본과 범위", "Sample and scope"),
    text: a.variables.join(" · "),
    signal,
    evidence: [
      [t("분석에 사용", "Included"), num(a.n)],
      [t("제외", "Excluded"), num(a.excluded)],
    ],
    check: signal
      ? t(
          "누락이 특정 그룹이나 시간대에 몰렸는지 확인하세요. 표본이 적으면 다른 기간과 비교하세요.",
          "Check for clustered omissions. Validate small samples with another period.",
        )
      : t(
          "결과를 적용할 대상과 표본이 일치하는지 확인하세요.",
          "Check that the sample represents the intended population.",
        ),
    attention: !!signal,
  };
  if (signal) findings.unshift(quality);
  else findings.push(quality);
  return findings;
}

export function monthlyFindings(
  t: T,
  source: Extract<Source, { kind: "monthly" }>,
): Finding[] {
  const { rows, target, names } = source;
  const focus = rows.filter((x) => x.month === rows[0].month);
  const partial = rows.filter((x) => !x.fullMonth || x.different).length;
  const missing = names.filter((name) => !focus.some((x) => x.name === name));
  const limited = !!partial || !!missing.length;
  const list: Finding[] = [
    {
      title: t("관측 범위", "Coverage"),
      text: t(
        `${new Set(rows.map((r) => r.month)).size}개월 · 회선별 월 자료 ${rows.length}건을 검토했습니다.`,
        `Reviewed ${rows.length} link records across ${new Set(rows.map((r) => r.month)).size} months.`,
      ),
      evidence: [
        [t("기준 월", "Reference month"), rows[0].month],
        [
          t("기준 월 회선", "Links observed"),
          focus.length + " / " + names.length,
        ],
        [t("기간·조건 확인 필요", "Review coverage or sampling"), num(partial)],
      ],
      check: missing.length
        ? t("기준 월 자료 없음", "Missing this month") +
          " · " +
          missing.join(", ")
        : t(
            "측정 간격과 한 달 전체가 포함됐는지 확인하세요.",
            "Check sampling intervals and full-month coverage.",
          ),
      signal: limited ? "coverage" : undefined,
      attention: limited,
    },
  ];
  for (const name of names) {
    const series = rows.filter((x) => x.name === name);
    if (!series.length) continue;
    const top = series.filter((x) => !x.check).sort((a, b) => b.use - a.use)[0];
    const check = series.some((x) => x.check);
    list.push({
      title: name,
      text: top
        ? t(
            `비교 가능한 월 중 P95 사용률은 ${top.month}에 가장 높았습니다. 목표는 ${num(target)}%입니다.`,
            `Peak monthly P95 utilization was in ${top.month} among comparable months. Target ${num(target)}%.`,
          )
        : t(
            "먼저 측정 조건을 확인하세요.",
            "Verify sampling conditions first.",
          ),
      evidence: series.map((row) => [
        row.month,
        formatUsage(row.use, target) + "% · " + decisionLabel(t, row),
      ]),
      check: check
        ? t(
            "계약 용량과 단위, 측정 간격과 제외된 표본을 확인하세요.",
            "Review contract, units, sampling and omissions.",
          )
        : t(
            "목표에 도달한 시간대의 예약 작업과 실제 지연 기록을 대조하세요.",
            "Compare transfer schedules with latency at peak hours.",
          ),
      attention: check,
      signal: check
        ? "check"
        : series.some((x) => x.decision === "upgrade")
          ? "upgrade"
          : series.some((x) => x.decision === "peaks")
            ? "peaks"
            : "hold",
    });
  }
  return list;
}
