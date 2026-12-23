import { useState } from "react";
import { num, type T } from "./lib";

type Period = {
  label: string;
  n: number;
  mean: number;
  peak: number;
  change: number | null;
};
type Direction = {
  key: "rx" | "tx" | "selected";
  column: string;
  unit: string;
  n: number;
  excluded: number;
  metrics: Record<string, number>;
  series: (number | null)[];
  peakAt: string;
  eventCount: number;
  events: {
    start: string;
    end: string;
    peakAt: string;
    n: number;
    peak: number;
  }[];
  hourly: {
    hour: number;
    n: number;
    mean: number;
    peak: number;
    above: number;
    days: number;
    aboveDays: number;
  }[];
  daily: Period[];
  weekly: Period[];
  monthly: Period[];
  trend: {
    first: number;
    last: number;
    n: number;
    change: number | null;
  } | null;
};
export type Traffic = {
  timeStatus: "regular" | "rowOrder" | "irregular" | "invalidTime";
  stepSeconds: number | null;
  threshold: number;
  sampled: boolean;
  labels: string[];
  directions: Direction[];
};

export function directionName(t: T, key: Direction["key"]) {
  return key === "rx"
    ? t("수신", "Inbound")
    : key === "tx"
      ? t("송신", "Outbound")
      : t("선택 열", "Selected");
}
function delta(n: number | null) {
  return n == null ? "—" : (n > 0 ? "+" : "") + num(n) + "%";
}

export function TrafficReview({
  t,
  data,
  primary,
}: {
  t: T;
  data: Traffic;
  primary: string;
}) {
  const [index, select] = useState(
    Math.max(
      0,
      data.directions.findIndex((part) => part.column === primary),
    ),
  );
  const [period, group] = useState<"daily" | "weekly" | "monthly">("daily");
  const d = data.directions[index] ?? data.directions[0];
  const clock =
    data.timeStatus === "regular" || data.timeStatus === "irregular";
  const repeated = d.hourly.filter((h) => h.aboveDays >= 2);
  const periods = {
    daily: t("일별", "Daily"),
    weekly: t("주별", "Weekly"),
    monthly: t("월별", "Monthly"),
  };
  const hour = (h: number) => String(h).padStart(2, "0") + ":00";
  const stamp = (s: string) => (clock ? s : "#" + s);
  return (
    <section className="trafficReview">
      <h3>{t("방향별 트래픽", "Traffic by direction")} · Mbps</h3>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>{t("방향", "Direction")}</th>
              <th>{t("평균", "Mean")}</th>
              <th>P90</th>
              <th>P95</th>
              <th>P99</th>
              <th>{t("최대", "Peak")}</th>
              <th>{t("최대 사용률", "Peak use")}</th>
              <th>{t("목표 초과", "Above target")}</th>
            </tr>
          </thead>
          <tbody>
            {data.directions.map((part) => (
              <tr key={part.key}>
                <td>
                  <strong className={"rate-" + part.key}>
                    {directionName(t, part.key)}
                  </strong>
                </td>
                {["mean", "p90", "p95", "p99", "peak"].map((k) => (
                  <td key={k}>{num(part.metrics[k])}</td>
                ))}
                <td>{num(part.metrics.peakUse)}%</td>
                <td>
                  {part.metrics.aboveTarget} / {part.n} (
                  {num((100 * part.metrics.aboveTarget) / part.n)}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.sampled && (
        <details className="basis"><summary>{t("계산 기준", "Method")}</summary><p>
          {t(
            "그래프는 방향별 구간 최대값을 포함한 축소 표본입니다. 모든 통계는 전체 유효 표본으로 계산했습니다.",
            "Chart sampled with per-direction block peaks. Statistics use all valid observations.",
          )}
        </p></details>
      )}
      <div className="row wrap between">
        <h3>{t("피크와 추세", "Peaks and trends")}</h3>
        <div className="seg">
          {data.directions.map((part, i) => (
            <button
              key={part.key}
              aria-pressed={i === index}
              className={i === index ? "on" : ""}
              onClick={() => select(i)}
            >
              {directionName(t, part.key)}
            </button>
          ))}
        </div>
      </div>
      <p className="meta">
        {d.column} · {d.unit} · {t("제외", "Excluded")} {d.excluded} ·{" "}
        {t("최대", "Peak")} {num(d.metrics.peak)} Mbps ({stamp(d.peakAt)})
      </p>
      {data.timeStatus === "rowOrder" && (
        <p className="warn">
          {t(
            "행 번호로 표시합니다. 시간대 분석에는 날짜와 시각이 필요합니다.",
            "Row numbers shown. Select a timestamp to analyze clock hours.",
          )}
        </p>
      )}
      {data.timeStatus === "invalidTime" && (
        <p className="warn">
          {t(
            "시각의 중복·역순·누락 또는 시간대 차이를 확인하세요. 행 번호로 표시하고 초과 표본을 합치지 않습니다.",
            "Check duplicates, order, missing times and UTC offsets. Rows are shown individually.",
          )}
        </p>
      )}
      {data.timeStatus === "irregular" && (
        <p className="warn">
          {t(
            "수집 간격이 다릅니다. 최단 간격보다 긴 곳은 구간을 나눕니다. 평균은 표본 기준입니다.",
            "Uneven spacing. Gaps longer than the shortest step split runs. Means are sample-based.",
          )}
        </p>
      )}
      <div className="trafficStats">
        <div>
          <small>{t("초과 구간", "Runs above target")}</small>
          <strong>{d.eventCount}</strong>
        </div>
        <div>
          <small>{t("최장 연속 표본 수", "Longest run · samples")}</small>
          <strong>{d.events[0]?.n ?? 0}</strong>
        </div>
        <div>
          <small>{t("후반 평균 증감률", "Second-half change")}</small>
          <strong>{delta(d.trend?.change ?? null)}</strong>
        </div>
      </div>
      {d.trend ? (
        <p className="note">
          {t("처음과 마지막 표본의 평균 비교", "First vs last sample means")} (
          {t("각", "each")} {d.trend.n}) · {num(d.trend.first)} →{" "}
          {num(d.trend.last)} Mbps
          {!d.trend.first &&
            t(" · 기준값 0으로 증감률 생략", " · zero baseline")}
        </p>
      ) : (
        <p className="note">
          {t(
            "전후반 비교에는 누락 없이 같은 간격의 표본 4개 이상이 필요합니다.",
            "Half comparison needs at least four evenly spaced rows without missing values.",
          )}
        </p>
      )}
      <p className="note">
        {t("목표", "Target")} {num(data.threshold)} Mbps ·{" "}
        {t(
          "초과한 첫 표본과 마지막 표본을 표시합니다. 실제 초과 지속 시간은 알 수 없습니다.",
          "Bounds show observed samples. Actual duration is unknown.",
        )}
      </p>
      {d.eventCount > 0 && (
        <div className="scroll">
          <table>
            <caption>
              {t(
                "연속 표본이 많은 순서로 최대 20개",
                "Longest runs · up to 20",
              )}
            </caption>
            <thead>
              <tr>
                {[
                  t("첫 초과", "First"),
                  t("마지막 초과", "Last"),
                  t("표본", "Samples"),
                  t("최대 Mbps", "Peak Mbps"),
                  t("최대 위치", "Peak at"),
                ].map((v) => (
                  <th key={v}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.events.map((e) => (
                <tr key={e.start}>
                  <td>{stamp(e.start)}</td>
                  <td>{stamp(e.end)}</td>
                  <td>{e.n}</td>
                  <td>{num(e.peak)}</td>
                  <td>{stamp(e.peakAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {clock && (
        <>
          <h3>{t("시간대별 부하", "Load by hour")}</h3>
          <p className="note">
            {repeated.length
              ? t(
                  "이틀 이상 목표를 넘은 시간대",
                  "Hours above target on at least two dates",
                ) +
                " · " +
                repeated.map((h) => hour(h.hour)).join(", ")
              : t(
                  "이틀 이상 목표를 초과한 시간대가 관측되지 않았습니다.",
                  "No hour exceeded target on two or more observed dates.",
                )}
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    t("시작 시각", "Hour"),
                    t("평균 Mbps", "Mean Mbps"),
                    t("최대 Mbps", "Peak Mbps"),
                    t("초과 / 표본", "Above / samples"),
                    t("초과일 / 관측일", "Days above / observed"),
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.hourly.map((h) => (
                  <tr key={h.hour}>
                    <td>{hour(h.hour)}</td>
                    <td>
                      <div className="rateBar">
                        <meter
                          value={h.mean}
                          min={0}
                          max={Math.max(d.metrics.peak, data.threshold)}
                          aria-label={hour(h.hour)}
                        />
                        {num(h.mean)}
                      </div>
                    </td>
                    <td>{num(h.peak)}</td>
                    <td className={h.above ? "overRate" : ""}>
                      {h.above} / {h.n}
                    </td>
                    <td>
                      {h.aboveDays} / {h.days}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row wrap between">
            <h3>{t("기간별 추세", "Period trends")}</h3>
            <div className="seg">
              {(["daily", "weekly", "monthly"] as const).map((k) => (
                <button
                  key={k}
                  className={period === k ? "on" : ""}
                  aria-pressed={period === k}
                  onClick={() => group(k)}
                >
                  {periods[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    t("기간", "Period"),
                    t("표본", "Samples"),
                    t("평균 Mbps", "Mean Mbps"),
                    t("최대 Mbps", "Peak Mbps"),
                    t("평균 증감률", "Mean change"),
                  ].map((v) => (
                    <th key={v}>{v}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d[period].map((p) => (
                  <tr key={p.label}>
                    <td>{p.label}</td>
                    <td>{p.n}</td>
                    <td>{num(p.mean)}</td>
                    <td>{num(p.peak)}</td>
                    <td>{delta(p.change)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="basis"><summary>{t("계산 기준", "Method")}</summary><p>
            {t(
              "최근 12개 관측 기간까지 표시합니다. 직전 관측 기간의 평균이 없거나 0이면 증감률은 생략합니다. 일부 기간만 수집한 경우 비교에 주의하세요.",
              "Last 12 observed periods. No change rate for missing or zero prior means. Coverage may differ.",
            )}
          </p></details>
        </>
      )}
    </section>
  );
}
