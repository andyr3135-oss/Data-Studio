import { type ReactNode } from "react";
import { formatUsage, num, type T } from "./lib";
import {
  compareBudget,
  emptyBudget,
  exampleBudget,
  terms,
  validBudget,
  type Budget,
  type Vendor,
  type Term,
} from "./contracts";
import { monthOffset, type capacityPlan } from "./capacityReview";

type Plan = NonNullable<ReturnType<typeof capacityPlan>> & {
  limited: boolean;
};

export function BudgetSettings({
  t,
  value: b,
  change,
  label,
  children,
  invalid = false,
}: {
  t: T;
  value: Budget;
  change: (next: Budget) => void;
  label?: string;
  children?: ReactNode;
  invalid?: boolean;
}) {
  const update = (patch: Partial<Budget>) => change({ ...b, ...patch });
  const defaults = emptyBudget();
  const used =
    b.vendors.some(
      (v, i) =>
        v.name !== defaults.vendors[i]?.name ||
        v.to ||
        v.next ||
        v.once ||
        v.lead,
    ) ||
    b.monthly ||
    b.benefit ||
    b.term !== defaults.term ||
    b.demo;
  const amount = (value: string, set: (v: string) => void) => (
    <input
      type="text"
      inputMode="numeric"
      placeholder="—"
      maxLength={10}
      value={value}
      onChange={(e) => set(e.target.value)}
    />
  );
  return (
    <details
      className="reportSettings"
      data-invalid={invalid || !validBudget(b)}
    >
      <summary>
        {t("업체 견적·예상 편익 입력", "Vendor quotes and benefits")}
        {label && " · " + label}
      </summary>
      <div className="row between wrap">
        <small>
          {t(
            "같은 회선과 약정 조건으로 비교하세요. 금액은 부가세 기준을 통일해 원 단위로 입력하세요.",
            "Use the same link, term and tax basis. Enter whole KRW.",
          )}
        </small>
        <button
          type="button"
          onClick={() => {
            if (used) {
              if (
                confirm(
                  t(
                    "이 회선의 견적과 편익을 지울까요?",
                    "Clear quotes and benefits for this link?",
                  ),
                )
              )
                change(emptyBudget());
            } else change(exampleBudget());
          }}
        >
          {used
            ? t("견적 초기화", "Clear quotes")
            : t("가상 견적 3개로 연습", "Try 3 fictional quotes")}
        </button>
      </div>
      <div className="reviewInputs">
        <label>
          {t("현재 월요금 (원)", "Current monthly KRW")}
          {amount(b.monthly, (monthly) => update({ monthly }))}
        </label>
        <label>
          {t("공통 약정", "Common term")}
          <select
            value={b.term}
            onChange={(e) => update({ term: Number(e.target.value) as Term })}
          >
            {terms.map((n) => (
              <option key={n} value={n}>
                {n
                  ? n + t("개월", " months")
                  : t("무약정 · 12개월 비교", "No term · compare 12 months")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("월 예상 손실 절감액 (원)", "Monthly avoided loss (KRW)")}
          {amount(b.benefit, (benefit) => update({ benefit }))}
        </label>
        {children}
      </div>
      <small>
        {t(
          "손실 절감액은 지연·중단 감소로 매월 아낄 금액의 가정입니다. 통신요금 차액은 제외하세요. 모르면 비워 두세요.",
          "Enter assumed monthly losses avoided by reducing delays or downtime. Exclude fee changes. Leave unknown values blank.",
        )}
      </small>
      {b.vendors.map((v, i) => {
        const patch = (fields: Partial<Vendor>) =>
          update({
            vendors: b.vendors.map((item, j) =>
              j === i ? { ...item, ...fields } : item,
            ),
          });
        return (
          <div className="quoteRow" key={i}>
            <label>
              {t("업체", "Vendor")} {i + 1}
              <input
                maxLength={28}
                value={v.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              {t("제안 Mbps", "Offered Mbps")}
              {amount(v.to, (to) => patch({ to }))}
            </label>
            <label>
              {t("월요금 (원)", "Monthly KRW")}
              {amount(v.next, (next) => patch({ next }))}
            </label>
            <label>
              {t("일회성 비용 (원)", "Upfront KRW")}
              {amount(v.once, (once) => patch({ once }))}
            </label>
            <label>
              {t("개통 기간 (개월)", "Lead time (months)")}
              {amount(v.lead, (lead) => patch({ lead }))}
            </label>
          </div>
        );
      })}
      <small>
        {t(
          "설치비·위약금·전환비를 합산하세요. 일회성 비용이 없으면 0, 미정이면 빈칸으로 두세요. 미정 견적은 최저가 비교에서 제외합니다.",
          "Include installation, termination and migration costs. Enter 0 for none. Unknown upfront cost excludes the quote from ranking.",
        )}
      </small>
      {b.demo && (
        <p className="warn">
          {t(
            "연습용 가상 금액입니다. 실제 견적은 초기화 후 입력하세요.",
            "Fictional inputs. Clear before entering actual quotes.",
          )}
        </p>
      )}
      {!validBudget(b) && (
        <p className="warn">
          {t(
            "업체명을 구분하고 제안 속도와 월요금을 입력하세요. 속도는 1 이상, 금액은 0 이상인 정수로 최대 10억, 개통 기간은 0~120개월입니다.",
            "Use distinct vendor names, positive whole speeds and nonnegative whole fees up to one billion. Lead time is 0–120 whole months.",
          )}
        </p>
      )}
    </details>
  );
}

const signed = (value: number | null) =>
  value == null ? "—" : (value > 0 ? "+" : "") + num(value);

export function Investment({
  t,
  plan: p,
  budget,
  stamp,
  name,
  caution,
}: {
  t: T;
  plan: Plan;
  budget: Budget;
  stamp?: string;
  name?: string;
  caution?: string;
}) {
  const result = compareBudget(budget, p);
  if (!result) return null;
  const { best, months, quotes, benefit, baseline, gap, qualified, expedite } =
    result;
  const money = (v: number | null) =>
    v == null ? "—" : num(v) + t("원", " KRW");
  const delta = (v: number | null) =>
    v == null ? "—" : signed(v) + t("원", " KRW");
  const at = (offset: number) =>
    monthOffset(stamp, offset) ??
    (offset === 0
      ? t("관측 시점", "At observation")
      : offset + t("개월 후", " months later"));
  const due = p.targetMonth;
  const hold = p.limited || !p.recommended;
  const decision = hold
    ? t("승인 보류 · 측정 자료 확인", "Defer approval · verify measurements")
    : due === 0
      ? t(
          "목표 사용률 도달 · 증설 협의 착수",
          "Utilization target reached · initiate review",
        )
      : due != null && due <= p.months
        ? t("예산 확보 및 개통 준비", "Plan funding and delivery")
        : p.peakAtTarget
          ? t("혼잡 시간대 영향 확인 후 결정", "Check peak impact first")
          : t("현 용량 유지 검토", "Consider retaining current capacity");
  const when = hold
    ? t("자료 재확인 후 일정 산정", "Validate inputs before scheduling")
    : due === 0
      ? t(
          "관측 시점에 이미 목표 도달. 최신 부하를 재확인하세요.",
          "Already at target when observed. Confirm current load.",
        )
      : due == null
        ? p.growth == null
          ? t(
              "시점 미정 · 연 증가율 필요",
              "Timing unknown · enter annual growth",
            )
          : t("가정상 목표 미도달", "Target not reached under assumptions")
        : !Number.isFinite(due)
          ? t("120개월 내 목표 미도달", "Not reached within 120 months")
          : t("목표 도달 예상 ", "Target expected ") + at(due);
  const tied = qualified.filter((q) => q.total === best.total);
  function schedule(q: (typeof quotes)[number]) {
    if (q.issue)
      return {
        short: t("용량 미달", "Too small"),
        incomplete: t("비용 미정", "Fee TBD"),
        verify: t("자료 확인", "Verify"),
        notUpgrade: t("증설 아님", "No increase"),
      }[q.issue];
    if (!q.lead) return t("기간 미정", "Lead TBD");
    const lead = num(+q.lead) + t("개월", " mo");
    if (q.orderMonth == null || due == null) return lead;
    if (due === 0) return lead + t(" · 즉시 협의", " · review now");
    if (+q.lead > due) return lead + t(" · 기한 초과", " · too late");
    return lead + " · " + at(q.orderMonth);
  }
  return (
    <section className="investment">
      <h3>
        {name && name + " · "}
        {decision}
      </h3>
      {budget.demo && (
        <p className="warn">
          {t(
            "가상 견적·편익 포함 · 실제 통신사 요금과 무관합니다.",
            "Fictional quotes and benefits. No actual carrier rates.",
          )}
        </p>
      )}
      {caution && <p className="warn">{caution}</p>}
      <p>
        {t("현재 ", "Current ")}
        {num(p.limit)} Mbps · {t("검토 용량 ", "Review capacity ")}
        <strong>
          {p.recommended ? num(p.recommended) + " Mbps" : "—"}
        </strong> · {t("관측 사용률 (P95) ", "Observed use (P95) ")}
        {formatUsage(p.use, p.target)}%
        {best && (
          <>
            {" "}
            → {best.name} {num((100 * p.p95) / Number(best.to))}%
          </>
        )}{" "}
        · {t("목표 ", "Target ")}
        {p.target}% ·{" "}
        {p.growth == null
          ? t("현재 수요 기준", "Observed demand")
          : t("연 ", "Annual ") +
            num(p.growth) +
            "% · " +
            p.months +
            t("개월 수요 기준", " months of demand growth")}
      </p>
      <p>
        {when}
        {!hold &&
          p.fullMonth != null &&
          Number.isFinite(p.fullMonth) &&
          p.fullMonth > 0 &&
          t(" · 현 회선 한계 예상 ", " · Capacity expected to run out ") +
            at(p.fullMonth)}
        {best &&
          !hold &&
          due != null &&
          Number.isFinite(due) &&
          due > 0 &&
          (best.orderMonth == null
            ? t(
                " · 발주월 산정에 개통 기간 필요",
                " · Enter lead time for order date",
              )
            : " · " +
              best.name +
              (+best.lead > due
                ? t(
                    " 개통 지연 예상 · 단축 협의 필요",
                    " likely late · negotiate faster delivery",
                  )
                : t(" 발주 기한 ", " order by ") + at(best.orderMonth)))}
      </p>
      {best && (
        <div className="trafficStats">
          <div>
            <small>
              {months}
              {t("개월 최저 총비용", " months · lowest total")}
            </small>{" "}
            <strong>{money(best.total)}</strong>
          </div>
          <div>
            <small>{t("현행 대비 증감", "Change vs current")}</small>{" "}
            <strong>{delta(best.extra)}</strong>
          </div>
          <div>
            <small>{t("예상 순편익", "Expected net benefit")}</small>{" "}
            <strong>{delta(best.net)}</strong>
          </div>
          <div>
            <small>{t("손익분기 월 절감액", "Break-even savings / mo")}</small>{" "}
            <strong>{money(best.breakEven)}</strong>
          </div>
        </div>
      )}
      {!quotes.length ? (
        <p className="note">
          {t(
            "견적 미입력 · 증설 속도, 월요금과 일회성 비용을 확보하면 총비용과 손익분기점을 비교할 수 있습니다.",
            "No quotes yet. Collect speed, monthly fee and upfront cost to compare total costs and break-even savings.",
          )}
        </p>
      ) : (
        <>
          <p>
            <strong>
              {best
                ? (qualified.length === 1
                    ? t("비교 가능 1곳", "One eligible quote")
                    : gap === 0
                      ? t("공동 최저", "Tied lowest")
                      : t("증설 조건 충족 최저가", "Lowest qualifying cost")) +
                  " · " +
                  tied.map((q) => q.name).join(", ")
                : t(
                    "총비용 비교 가능한 증설안 없음",
                    "No eligible upgrade for ranking",
                  )}
            </strong>
            {gap != null &&
              gap > 0 &&
              " · " +
                qualified[1].name +
                t(" 대비 ", " costs ") +
                money(gap) +
                t(" 절감", " more")}
          </p>
          {expedite && (
            <p>
              {t("동시 발주 시 ", "If ordered together, ")}
              {expedite.name}
              {t(" 개통이 ", " activates ")}
              {expedite.months}
              {t("개월 빠릅니다. 추가 총비용 ", " mo earlier. Extra cost ")}
              {money(expedite.premium)}
              {t(
                "과 지연에 따른 손실을 비교하세요.",
                " should be weighed against the cost of waiting.",
              )}
            </p>
          )}
          <p className="meta">
            {t("단위 원", "KRW")} ·{" "}
            {budget.term
              ? months + t("개월 약정", " month term")
              : t("무약정 · 12개월", "No term · 12 months")}{" "}
            · {t("현행 월 ", "Current / mo ")}
            {budget.monthly ? num(+budget.monthly) : "—"} ·{" "}
            {t("유지 총액 ", "Keep current ")}
            {num(baseline)} · {t("월 손실 절감 가정 ", "Assumed savings / mo ")}
            {num(benefit)}
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    t("업체", "Vendor"),
                    "Mbps",
                    t("월요금", "Monthly"),
                    t("일회성", "Upfront"),
                    t("총비용", "Total"),
                    t("유지 대비", "vs current"),
                    t("순편익", "Net benefit"),
                    t("개통 기간 · 발주월", "Lead · order by"),
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quotes.map((q) => (
                  <tr
                    key={q.name}
                    className={tied.includes(q) ? "bestQuote" : ""}
                  >
                    <td>{q.name}</td>
                    <td>{num(+q.to)}</td>
                    <td>{num(+q.next)}</td>
                    <td>{q.once ? num(+q.once) : "—"}</td>
                    <td>{num(q.total)}</td>
                    <td>{signed(q.extra)}</td>
                    <td>{signed(q.net)}</td>
                    <td>{schedule(q)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {best && (
            <p>
              {best.name} · {t("월 차액 ", "Monthly change ")}
              {delta(best.delta)} · {t("첫 12개월 차액 ", "First 12 months ")}
              {delta(best.year)} · {t("초기 비용 회수 ", "Payback ")}
              {Number(best.once) === 0
                ? t("초기 비용 없음", "No upfront fee")
                : best.net == null
                  ? t("산정 보류", "Unknown")
                  : best.payback == null || best.payback > months
                    ? t("기간 내 미회수", "Not within period")
                    : num(best.payback) + t("개월", " months")}
            </p>
          )}
          {best && (
            <p className={best.net != null && best.net < 0 ? "warn" : "note"}>
              {baseline == null
                ? t(
                    "현재 월요금을 입력해야 유지 대비 증감과 순편익을 계산할 수 있습니다.",
                    "Enter current fee for incremental cost and net benefit.",
                  )
                : benefit == null
                  ? t(
                      "손실 절감액 미입력 · 손익분기 월 절감액 이상을 확보할 수 있는지 확인하세요.",
                      "Avoided loss unknown. Verify that savings can reach break-even.",
                    )
                  : best.net! < 0
                    ? t(
                        "입력한 절감액으로는 추가 비용을 충당하지 못합니다. 재견적이나 운영 개선을 검토하세요.",
                        "Assumed savings fall short of added costs. Review pricing or operating changes.",
                      )
                    : best.net === 0
                      ? t(
                          "가정상 손익분기입니다.",
                          "Break-even under assumptions.",
                        )
                      : t(
                          "예상 순편익은 입력 가정에 따른 값입니다. 승인 전에 실제 손실 기록과 개통 조건을 확인하세요.",
                          "Positive under assumptions. Check actual losses and delivery terms before approval.",
                        )}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function InvestmentNotes({ t }: { t: T }) {
  return (
    <p className="note">
      {t(
        "발주 기한은 관측 기준 목표 도달월에서 개통 기간을 뺀 값입니다. 같은 부하에서 사용률을 비교합니다. 최저가는 검토 용량을 충족하고 총비용이 확인된 증설안 기준입니다. 총비용은 월요금 × 개월 수 + 일회성 비용입니다. 순편익은 개통 후 같은 기간의 손실 절감액에서 현행 대비 추가 비용을 뺀 값입니다. 요금과 절감액은 매월 일정하며 개통 대기 중 손실은 제외합니다.",
        "Order by the target month less lead time, relative to observation. Usage assumes the same load. Only sized, fully priced upgrades qualify. Total = monthly fee × months + upfront cost. Net benefit = assumed avoided loss after activation less incremental cost over the same period. Fees and savings are held constant. Losses while waiting are excluded.",
      )}
    </p>
  );
}
