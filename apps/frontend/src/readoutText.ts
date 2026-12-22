import {
  num,
  formatUsage,
  type T,
  type Result,
  type Workspace,
} from "./lib.ts";
import { initialAssumptions, reviewCapacity } from "./capacityReview.ts";

export type Reading = {
  headline: string;
  evidence: string;
  next: string;
  attention?: boolean;
};

export function startingColumn(w: Workspace) {
  const m = w.network;
  if (m) return m.rx >= 0 ? m.rx : m.tx;
  const usable = w.quality.columns.findIndex(
    (c) => c.kind === "number" && c.mean != null && !identifier(c.name),
  );
  return usable >= 0 ? usable : 0;
}
export function identifier(name: string) {
  return /(?:^|[\s_-])(?:id|code|zip|phone|serial|no\.?|index)(?:$|[\s_-])|번호|식별|연락처|우편|코드|순번|아이디/i.test(
    name,
  );
}

export function tableReading(w: Workspace, column: number, t: T): Reading {
  const { count, columns, missing, duplicates } = w.quality;
  const col = columns[column];
  const bad = columns.reduce((sum, c) => sum + c.bad, 0);
  const quality = t(
    `빈칸 ${num(missing)}개 · 형식 오류 ${num(bad)}개 · 중복 행 ${num(duplicates)}개`,
    `${num(missing)} empty cells · ${num(bad)} format errors · ${num(duplicates)} duplicate rows`,
  );
  const attention = !!(missing || bad || duplicates);
  const correct = t(
    "비어 있거나 형식이 다른 값과 중복 행이 실제 기록인지 확인하세요.",
    "Check blanks, inconsistent entries and repeated rows against the source.",
  );
  if (!count || !col)
    return {
      headline: t("아직 읽을 행이 없습니다.", "No rows to read yet."),
      evidence: quality,
      next: t(
        "데이터가 있는 시트를 선택하세요.",
        "Select a sheet containing data.",
      ),
      attention: true,
    };
  const m = w.network;
  if (m) {
    const directions = (["rx", "tx"] as const).filter((k) => m[k] >= 0);
    const valid = directions.every((k) => {
      const c = columns[m[k]];
      return (
        c?.distribution &&
        c.distribution.min >= 0 &&
        count - c.bad - c.missing >= 2 &&
        !!m[k === "rx" ? "rxUnit" : "txUnit"]
      );
    });
    if (!valid || !directions.length)
      return {
        headline: t(
          "전송률을 해석하기 전에 열과 단위를 확인하세요.",
          "Check the rate columns and units first.",
        ),
        evidence: quality,
        next: t(
          "수신과 송신은 각각 음수가 아닌 값이 두 개 이상 필요합니다. 이전 서버라면 재시작하세요.",
          "Each direction needs at least two nonnegative values. Restart an older server.",
        ),
        attention: true,
      };
    const lines = directions.map((k) => {
      const c = columns[m[k]],
        unit = k === "rx" ? m.rxUnit : m.txUnit;
      const d = c.distribution!;
      const direction =
        k === "rx" ? t("수신", "Inbound") : t("송신", "Outbound");
      return t(
        `${direction}은 측정값의 약 95%가 ${num(d.p95)} ${unit} 이하이고 최대 ${num(d.max)} ${unit}입니다.`,
        `About 95% of ${direction.toLowerCase()} readings are at or below ${num(d.p95)} ${unit}, with a peak of ${num(d.max)} ${unit}.`,
      );
    });
    const few = directions.some(
      (k) => count - columns[m[k]].missing - columns[m[k]].bad < 10,
    );
    return {
      headline: lines.join(" "),
      evidence: quality,
      next: attention
        ? correct
        : few
          ? t(
              "표본이 적습니다. 다른 시간대의 측정값을 더 모아 비교하세요.",
              "Samples are limited. Include more hours before comparing.",
            )
          : t(
              "혼잡 여부를 보려면 계약 속도와 목표 사용률을 확인한 뒤 분석하세요.",
              "To assess congestion, verify the contracted speed and target utilization first.",
            ),
      attention: attention || few,
    };
  }
  const n = count - col.missing - col.bad,
    d = col.distribution;
  if (col.kind !== "number" || col.mean == null || identifier(col.name))
    return {
      headline: t(
        `‘${col.name}’ 열에는 빈칸을 제외하고 서로 다른 값이 ${num(col.unique)}개 있습니다.`,
        `“${col.name}” contains ${num(col.unique)} distinct nonblank values.`,
      ),
      evidence: quality,
      attention,
      next: attention
        ? correct
        : t(
            "평균을 비교하려면 금액이나 소요 시간처럼 크기에 의미가 있는 열을 선택하세요.",
            "Choose a measurable quantity such as cost or duration to compare averages.",
          ),
    };
  return {
    headline: d
      ? d.min === d.max
        ? t(
            `‘${col.name}’의 유효한 값 ${num(n)}개가 모두 ${num(d.min)}입니다.`,
            `All ${num(n)} valid values in “${col.name}” equal ${num(d.min)}.`,
          )
        : t(
            `‘${col.name}’의 평균은 ${num(col.mean)}이고, 순서대로 놓았을 때 가운데 값은 ${num(d.median)}입니다.`,
            `“${col.name}” averages ${num(col.mean)}. The middle value when sorted is ${num(d.median)}.`,
          )
      : t(
          `‘${col.name}’의 평균은 ${num(col.mean)}입니다.`,
          `“${col.name}” averages ${num(col.mean)}.`,
        ),
    evidence: [
      d &&
        t(
          `범위 ${num(d.min)} ~ ${num(d.max)}`,
          `Range ${num(d.min)} to ${num(d.max)}`,
        ),
      t(`유효 ${num(n)}행`, `${num(n)} valid rows`),
      quality,
    ]
      .filter(Boolean)
      .join(" · "),
    attention: attention || !!col.outliers || n < 10,
    next: attention
      ? correct
      : col.outliers
        ? t(
            `다른 값과 멀리 떨어진 값이 ${num(col.outliers)}개 있습니다. 원본과 단위를 먼저 확인하세요.`,
            `Check the source and units of ${num(col.outliers)} possible outliers.`,
          )
        : n < 10
          ? t(
              "표본이 적어 다른 기간에도 같은지 확인이 필요합니다.",
              "Check another period before generalizing from a small sample.",
            )
          : t(
              "분포 차트에서 값이 몰린 구간을 살펴보세요.",
              "Open the distribution chart to see where readings cluster.",
            ),
  };
}

export function resultReading(a: Result["result"], t: T) {
  const { spec, metrics: b } = a;
  if (spec.method === "capacity") {
    const plan = reviewCapacity(a, initialAssumptions);
    if (!plan)
      return t(
        "단위와 회선 용량을 다시 확인하세요.",
        "Verify units and line capacity.",
      );
    const { quality: q } = plan;
    if (plan.limited)
      return [
        q.mismatch &&
          t(
            "최대 전송률이 계약 용량을 넘었습니다. 단위와 계약 속도를 확인하세요.",
            "Peak traffic exceeds the contract. Check units and line speed.",
          ),
        q.peer &&
          t("반대 방향의 값도 확인하세요.", "Check the missing direction."),
        q.spacing && t("측정 간격을 확인하세요.", "Check sample spacing."),
        q.gaps &&
          t("제외된 측정값을 확인하세요.", "Check the excluded readings."),
        q.small &&
          t(
            "다른 시간대의 표본을 더 모으세요.",
            "Collect more samples across different hours.",
          ),
        t(
          "자료를 확인할 때까지 증설 판단을 보류하세요.",
          "Defer any upgrade decision until the data are verified.",
        ),
      ]
        .filter(Boolean)
        .join(" ");
    const hours = [...new Set(plan.streams.flatMap((d) => d.hours))].sort(
      (a, b) => a - b,
    );
    const window = hours
      .slice(0, 4)
      .map((h) => String(h).padStart(2, "0") + ":00")
      .join(", ");
    const lead =
      plan.status === "upgrade"
        ? t(
            `관측 부하를 목표 안에 두려면 ${num(plan.recommended)} Mbps부터 검토하세요. 먼저 대용량 전송을 분산한 뒤 다시 측정하세요.`,
            `Review capacity from ${num(plan.recommended)} Mbps. Stagger bulk transfers and measure again before upgrading.`,
          )
        : plan.status === "peaks"
          ? t(
              "일부 순간에만 목표에 도달했습니다. 그때 실제 지연이 있었는지 확인하세요.",
              "Only peaks reached the target. Check for delays at those times.",
            )
          : t(
              "최대치도 목표 미만입니다. 같은 조건에서 다음 기간을 비교하세요.",
              "Even the peak is below target. Compare the next period under the same conditions.",
            );
    return (
      t(
        `방향별 95백분위 중 가장 높은 사용률은 ${formatUsage(plan.use, plan.target)}%입니다. `,
        `The highest directional utilization at the 95th percentile is ${formatUsage(plan.use, plan.target)}%. `,
      ) +
      lead +
      (window
        ? t(
            ` 여러 날 목표를 넘긴 시간대에 ${window}가 포함됩니다.`,
            ` Repeated hours above target include ${window}.`,
          )
        : "")
    );
  }
  if (a.excluded || a.issues.includes("invalidNumbers"))
    return t(
      "제외된 행이 특정 기간이나 그룹에 몰려 있는지 확인하세요. 결과가 달라질 수 있습니다.",
      "Check whether excluded rows cluster in one period or group. This can change the result.",
    );
  if (a.n < 10)
    return t(
      "표본이 적습니다. 다른 기간이나 더 많은 관측값에서도 같은 결과가 나오는지 확인하세요.",
      "Check more observations or another period before generalizing from this small sample.",
    );
  switch (spec.method) {
    case "summary":
      return t(
        "평균과 가운데 값이 다르면 큰 값이나 작은 값 몇 개가 평균을 끌어당겼는지 분포에서 확인하세요.",
        "If the mean and median differ, check the chart for extreme values pulling the mean.",
      );
    case "correlation":
      return t(
        "산점도에서 일부 점이 관계를 좌우하는지, 서로 다른 그룹이 섞여 있는지 확인하세요.",
        "Look for influential points or separate groups in the scatter plot.",
      );
    case "regression":
      return t(
        "관측 범위 안에서 예측값과 실측값의 차이가 커지는 구간을 확인하세요.",
        "Within the observed range, look for larger errors between fitted and observed values.",
      );
    case "anova":
      return t(
        "어느 그룹이 다른지는 그룹별 표본 수와 평균을 대조하고 추가 비교로 확인하세요.",
        "Check group sizes and means. Follow-up comparisons are needed to identify differing groups.",
      );
    default:
      return b.low != null && b.high != null && b.low <= 0 && b.high >= 0
        ? t(
            "차이의 방향이 분명하지 않습니다. 업무에서 중요하게 볼 최소 차이와 표본 수를 먼저 정하세요.",
            "The direction of the difference is uncertain. Define a meaningful difference and plan sample size.",
          )
        : t(
            "평균 차이의 범위가 실제 의사결정에 영향을 줄 만큼 큰지 확인하세요.",
            "Compare the interval with the smallest difference that would affect a decision.",
          );
  }
}
