import { useState, type ReactNode } from "react";
import { ReportButton, ReportPreview, type Audience } from "./ReportPreview";
import { formatUsage, num, type T } from "./lib";
import { emptyBudget, validBudget, type Budget } from "./contracts";
import { capacityPlan } from "./capacityReview";
import { BudgetSettings, Investment, InvestmentNotes } from "./Investment";
import { decisionLabel, periodSummary, type Comparison } from "./monthly";

type Props = {
  t: T;
  rows: Comparison[];
  names: string[];
  target: number;
  engine: string;
  example: boolean;
};
type Scenario = { budget: Budget; growth: string };
const blank: Scenario = { budget: emptyBudget(), growth: "" };
function validScenario(s: Scenario) {
  return (
    validBudget(s.budget) &&
    (!s.growth || (/^\d+(\.\d+)?$/.test(s.growth) && Number(s.growth) <= 100))
  );
}
const signed = (x: number | null) =>
  x == null ? "—" : (x > 0 ? "+" : "") + num(x);
const percent = (x: number | null) => (x == null ? "—" : signed(x) + "%");

function notes(t: T, x: Comparison) {
  const rates = [x.rx, x.tx];
  return [
    x.fullMonth === false && t("월 전체 관측 미확인", "Incomplete month"),
    x.fullMonth == null && t("월 범위 확인 필요", "Check coverage"),
    !x.regular && t("불규칙 간격", "Irregular intervals"),
    (!x.rx || !x.tx) && t("단방향", "One direction only"),
    rates.some((d) => d && d.n < 10) &&
      t("표본 10개 미만", "Fewer than 10 samples"),
    rates.some((d) => d?.excluded) && t("제외값 있음", "Excluded readings"),
    x.peak > x.limit && t("최대치가 계약 용량 초과", "Peak exceeds capacity"),
    x.different &&
      t("전월과 측정 조건 다름", "Sampling differs from prior month"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function action(t: T, x: Comparison) {
  switch (x.decision) {
    case "check":
      return t(
        "단위·계약 속도와 표본 누락을 먼저 확인하고 다시 계산하세요. 용량은 참고값입니다.",
        "Verify units, line rate and gaps, then rerun. Sizing is provisional.",
      );
    case "upgrade":
      return t(
        "P95가 목표 이상입니다. 반복 전송을 분산한 후에도 부하가 유지되면 증설 견적을 비교하세요.",
        "P95 meets or exceeds target. Stagger bulk transfers and compare quotes if the load persists.",
      );
    case "peaks":
      return t(
        "피크만 목표에 도달했습니다. 해당 시각의 업무 지연·손실과 예약 전송을 대조하세요.",
        "Only peaks reach target. Check delays, losses and scheduled transfers at peak times.",
      );
    case "hold":
      return t(
        "최대치도 목표 미만입니다. 현 용량을 유지하며 다음 달 같은 조건으로 비교하세요.",
        "Peak stays below target. Retain capacity and compare under similar conditions next month.",
      );
  }
}

export function OperationsSummary({
  t,
  rows,
  names,
  target,
  example,
  offers,
}: Props & { offers: Map<string, Scenario> }) {
  const month = rows[0].month;
  const latest = rows.filter((x) => x.month === month);
  const missing = names.filter((name) => !latest.some((x) => x.name === name));
  return (
    <article className="investmentReport">
      <p className="meta">
        Data Studio · {t("기준 월", "Reference month")} {month} ·{" "}
        {t("관측 회선", "Observed links")} {latest.length} / {names.length}
      </p>
      {example && (
        <p className="warn">
          {t(
            "합성 예제 포함 · 통신사별 품질 평가에 사용할 수 없습니다.",
            "Includes synthetic data. Do not use to assess carrier performance.",
          )}
        </p>
      )}
      {!!missing.length && (
        <p className="warn">
          {t("기준 월 자료 없음", "No data this month")} · {missing.join(", ")}
        </p>
      )}
      {latest.map((x) => {
        const s = offers.get(x.name) ?? blank;
        if (!validScenario(s)) return null;
        const plan = capacityPlan(
          x.p95,
          x.peak,
          x.limit,
          target,
          s.growth ? Number(s.growth) : null,
          s.budget.term || 12,
        );
        if (!plan)
          return (
            <p key={x.name} className="warn">
              {x.name} · {t("입력값 확인", "Check inputs")}
            </p>
          );
        return (
          <Investment
            key={x.name}
            t={t}
            name={x.name}
            budget={s.budget}
            stamp={month}
            plan={{ ...plan, limited: x.check }}
            caution={
              notes(t, x) && t("잠정 검토 · ", "Provisional · ") + notes(t, x)
            }
          />
        );
      })}
      <InvestmentNotes t={t} />
    </article>
  );
}

export function OperationsDetails({
  t,
  rows,
  target,
  names,
  example,
  engine,
}: Props) {
  const months = [...new Set(rows.map((x) => x.month))];
  return (
    <article className="operations reviewBody">
      <p className="meta">
        Data Studio · {engine} · {t("목표 사용률", "Target")} {target}%
      </p>
      {example && (
        <p className="warn">
          {t(
            "합성 예제 포함 · 통신사별 품질 평가에 사용할 수 없습니다.",
            "Includes synthetic data. Do not use to assess carrier performance.",
          )}
        </p>
      )}
      <h2>
        {t("월별 운영 상세", "Monthly operations")} · {months.at(-1)} –{" "}
        {months[0]}
      </h2>
      <p className="note">
        {t(
          "방향별 최대치와 P95는 각각 큰 값을 사용합니다. 검토 용량은 최대치와 P95 ÷ 목표 비율 중 큰 값을 1 Mbps 단위로 올림합니다. 전월비는 같은 방향의 직전 달 P95 기준이며 기준이 없거나 0이면 생략합니다.",
          "Take the larger directional peak and P95 independently. Round up the greater of peak and P95 divided by target ratio to whole Mbps. Changes use the previous calendar month in the same direction, omitting absent or zero baselines.",
        )}
      </p>
      <p className="note">
        {t(
          "초과는 목표선을 넘은 표본 수입니다. 반복 시간은 이틀 이상 초과가 있었던 시각입니다. 시간대와 수집 간격, 부분 월을 대조하고 실제 병목은 지연·손실 기록으로 확인하세요.",
          "Counts include samples strictly above target. Recurring hours exceed target on at least two dates. Compare time zones, cadence and coverage. Check delay and loss records to verify bottlenecks.",
        )}
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                t("회선", "Link"),
                t("관측 월", "Observed"),
                t("월 전체 미확인", "Incomplete"),
                t("자료 확인", "Check data"),
                t("증설 검토", "Review upgrade"),
                t("피크 점검", "Check peaks"),
                t("최고 P95 사용률", "Highest P95 use"),
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periodSummary(rows, names).map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td>
                  {s.observed} / {s.count}
                </td>
                <td>{s.partial}</td>
                <td>{s.check}</td>
                <td>{s.upgrades}</td>
                <td>{s.peaks}</td>
                <td>
                  {s.highest
                    ? formatUsage(s.highest.use, target) +
                      "% · " +
                      s.highest.month
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        {t(
          "관측 월은 표에 표시된 월 중 자료가 있는 월 수입니다. 자료 확인 대상은 최고 사용률과 증설·피크 검토 횟수에서 제외합니다. 부분 월도 한 달로 집계하므로 관측 기간을 함께 확인하세요.",
          "Counts use months shown. Data checks are excluded from highest use, upgrades and peaks. Partial months each count once. Check observation windows.",
        )}
      </p>
      {months.map((month) => {
        const group = rows.filter((x) => x.month === month);
        const missing = names.filter(
          (name) => !group.some((x) => x.name === name),
        );
        return (
          <div key={month}>
            <h2>{month}</h2>
            {!!missing.length && (
              <p className="warn">
                {t("측정 자료 없음", "No measurements")} · {missing.join(", ")}
              </p>
            )}
            {group.map((x) => {
              const warning = notes(t, x);
              return (
                <section key={x.name}>
                  <h3>
                    {x.name} · {decisionLabel(t, x)} · P95{" "}
                    {formatUsage(x.use, target)}%
                  </h3>
                  <p className="meta">
                    {x.start} – {x.end} ·{" "}
                    {x.regular ? num(x.step) + " s" : t("불규칙", "Irregular")}
                    {x.version &&
                      " · " + t("엔진 버전 ", "Engine version ") + x.version}
                  </p>
                  <p>
                    {t("계약", "Capacity")} {num(x.limit)} Mbps ·{" "}
                    {t("목표선", "Threshold")} {num((x.limit * target) / 100)}{" "}
                    Mbps · {t("검토 용량", "Review capacity")}{" "}
                    {x.required ? num(x.required) + " Mbps" : "—"}
                  </p>
                  {warning && <p className="warn">{warning}</p>}
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          {[
                            t("방향", "Direction"),
                            t("입력 단위", "Source unit"),
                            "P95 Mbps",
                            t("전월비", "MoM"),
                            t("최대 Mbps", "Peak Mbps"),
                            t("초과 / 유효", "Over / valid"),
                            t("제외", "Excluded"),
                          ].map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(["rx", "tx"] as const).map((k) => {
                          const d = x[k];
                          return (
                            d && (
                              <tr key={k}>
                                <td>{k.toUpperCase()}</td>
                                <td>{d.unit ?? "—"}</td>
                                <td>{num(d.p95)}</td>
                                <td>
                                  {percent(
                                    k === "rx" ? x.rxChange : x.txChange,
                                  )}
                                </td>
                                <td>{num(d.peak)}</td>
                                <td>
                                  {num(d.above)} / {num(d.n)}
                                </td>
                                <td>{num(d.excluded)}</td>
                              </tr>
                            )
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {(["rx", "tx"] as const).map((k) => {
                    const d = x[k];
                    return (
                      d && (
                        <p className="meta" key={k}>
                          {k.toUpperCase()} · {t("피크 시각", "Peak at")}{" "}
                          {d.peakAt ?? "—"} ·{" "}
                          {t("반복 시간", "Recurring hours")}{" "}
                          {d.repeatedHours
                            ?.map((h) => String(h).padStart(2, "0") + ":00")
                            .join(", ") || "—"}
                        </p>
                      )
                    );
                  })}
                  <p>{action(t, x)}</p>
                </section>
              );
            })}
          </div>
        );
      })}
    </article>
  );
}

export function OperationsReport(props: Props & { filter: ReactNode }) {
  const { t, rows } = props;
  const [offers, setOffers] = useState(new Map<string, Scenario>());
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState<Audience>("engineering");
  const full = audience === "engineering";
  const month = rows[0].month;
  const latest = rows.filter((x) => x.month === month);
  const invalid =
    !full && latest.some((x) => !validScenario(offers.get(x.name) ?? blank));
  function patch(name: string, change: Partial<Scenario>) {
    setOffers((old) =>
      new Map(old).set(name, { ...(old.get(name) ?? blank), ...change }),
    );
  }
  const period =
    full && month !== rows.at(-1)?.month
      ? rows.at(-1)?.month + "_" + month
      : month;
  return (
    <>
      <ReportButton t={t} open={() => setOpen(true)} />
      {open && (
        <ReportPreview
          t={t}
          title={
            full
              ? t("네트워크 종합 운영 보고서", "Network operations report")
              : t("월간 회선 증설 투자 검토", "Monthly link investments")
          }
          filename={"operations-" + audience + "-" + period + ".html"}
          audience={audience}
          changeAudience={setAudience}
          filter={props.filter}
          source={{
            kind: "monthly",
            rows: full ? rows : latest,
            audience,
            names: props.names,
            example: props.example,
            engine: props.engine,
            target: props.target,
          }}
          close={() => setOpen(false)}
          error={
            invalid
              ? t(
                  "기준 월의 견적 입력을 확인하세요.",
                  "Check quotes for the reference month.",
                )
              : undefined
          }
          hint={
            full
              ? t(
                  "표시한 모든 월의 부하와 초과 구간을 분석합니다. 견적 금액은 경영진 요약에서만 표시됩니다.",
                  "Covers all displayed months. Pricing appears only in the executive summary.",
                )
              : t(
                  "표시 기간의 가장 최근 월만 요약합니다. 공유 전에 회선명과 견적을 확인하세요.",
                  "Summarizes the last displayed month only. Review link names and quotes before sharing.",
                )
          }
          settings={
            !full &&
            latest.map((x) => {
              const s = offers.get(x.name) ?? blank;
              return (
                <BudgetSettings
                  t={t}
                  key={x.name}
                  value={s.budget}
                  invalid={!validScenario(s)}
                  label={x.name + " · " + month}
                  change={(budget) => patch(x.name, { budget })}
                >
                  <label>
                    {t("연 증가율 (%) · 0~100", "Annual growth (%) · 0–100")}
                    <input
                      inputMode="decimal"
                      type="text"
                      maxLength={12}
                      value={s.growth}
                      placeholder={t("미정", "Unknown")}
                      onChange={(e) =>
                        patch(x.name, { growth: e.target.value })
                      }
                    />
                  </label>
                </BudgetSettings>
              );
            })
          }
        >
          {full ? (
            <OperationsDetails {...props} />
          ) : (
            <OperationsSummary {...props} offers={offers} />
          )}
        </ReportPreview>
      )}
    </>
  );
}
