import { useState } from "react";
import { Calculator, Download } from "lucide-react";
import {
  compare,
  examples,
  preset,
  terms,
  type Example,
  type Quote,
  type Term,
} from "./contracts";
import { num, save, type Result, type T } from "./lib";

export function ContractExamples({
  t,
  result,
  growthCase,
}: {
  t: T;
  result?: Result["result"];
  growthCase?: {
    projected: number | null;
    months: number;
    growth: number | null;
    target: number;
    limited: boolean;
  };
}) {
  const [example, setExample] = useState<Example>("office");
  const [term, setTerm] = useState<Term>(36);
  const [q, setQuote] = useState(() => preset("office", 36));
  const labels = {
    branch: t("소규모 지점 · 100M → 500M", "Branch · 100M → 500M"),
    office: t("일반 사무실 · 500M → 1G", "Office · 500M → 1G"),
    static: t("고정 IP 사무실 · 500M → 1G", "Static IP office · 500M → 1G"),
  };
  const scenario = {
    branch: t(
      "매장 단말과 사무용 PC가 한 회선을 쓰는 지점에서 파일 전송이 늘어난 경우입니다.",
      "A branch sharing one line between checkout terminals and office PCs needs more file transfers.",
    ),
    office: t(
      "화상회의와 클라우드 백업이 겹치는 사무실에서 속도 변경을 검토하는 경우입니다.",
      "An office compares upgrades when video meetings overlap with cloud backups.",
    ),
    static: t(
      "협력사 접속용 고정 IP를 유지하는 사무실입니다. 예제는 유동 1개와 고정 1개의 요금을 합산합니다.",
      "An office keeps a static IP for partner access. This example adds the charges for one dynamic and one static IP.",
    ),
  };
  const plan = examples[example];
  const ip = plan.fixed
    ? t("유동 IP 1개 + 고정 IP 1개", "1 dynamic + 1 static IP")
    : t("유동 IP 1개", "1 dynamic IP");
  const base = preset(example, term);
  const edited = (Object.keys(q) as (keyof Quote)[]).some(
    (k) => q[k] !== base[k],
  );
  function apply(key: Example, months: Term) {
    if (
      edited &&
      !confirm(
        t(
          "입력한 견적을 예제 금액으로 바꿀까요?",
          "Replace your inputs with the example rates?",
        ),
      )
    )
      return;
    setExample(key);
    setTerm(months);
    setQuote(preset(key, months));
  }
  const title = (n: Term) =>
    n ? t(n / 12 + "년 약정", n / 12 + " yr") : t("무약정", "No commitment");
  const rates = result?.traffic?.directions.map((d) => d.metrics.p95);
  const p95 = rates?.length
    ? Math.max(...rates)
    : (result?.metrics.p95 ?? undefined);
  const values = compare(q, term, p95);
  const future =
    growthCase?.projected != null
      ? compare(q, term, growthCase.projected)
      : null;
  const money = (v: number | null) =>
    v == null ? "—" : (v > 0 ? "+" : "") + num(v) + t("원", " KRW");
  const field = (key: keyof Quote, label: string) => (
    <label>
      {label}
      <input
        type="number"
        step="1"
        min={key === "from" || key === "to" ? 1 : 0}
        max={1000000000}
        value={q[key]}
        placeholder={t("미입력", "Unknown")}
        onChange={(e) => setQuote({ ...q, [key]: e.target.value })}
      />
    </label>
  );
  const name = t("중소기업 회선 계약 예제", "Small business internet plans");
  const basis = t(
    "LG U+ 오피스넷 단독 요금 · 2026-12-15 확인 · 부가세 포함",
    "LG U+ OfficeNet standalone · checked 2026-12-15 · VAT included",
  );
  const description = t(
    "공개 요금 기반 연습용입니다. 실제 견적은 결합 할인과 IP 요금을 반영한 월 합계로 입력하세요.",
    "Practice with published rates. Enter monthly quote totals including IP fees and bundle discounts.",
  );
  const metricLabels = [
    t("월 차액", "Monthly difference"),
    t("첫 12개월 차액", "First 12 months"),
    t("약정 전체 차액", "Term difference"),
  ];
  const p95Label =
    rates && rates.length > 1
      ? t("수신·송신 중 높은 P95", "Higher directional P95")
      : t("분석한 방향의 P95", "Selected P95");
  function download() {
    if (!values) return;
    const rows = [
      [name, labels[example], title(term), ip],
      [
        basis,
        edited ? t("입력값 수정됨", "Edited inputs") : t("예제", "Example"),
      ],
      [t("비교안", "Plan"), "Mbps", t("월 합계 원", "Monthly KRW"), "P95 %"],
      [t("현재", "Current"), q.from, q.monthly, values.currentUse],
      [t("변경", "Candidate"), q.to, q.next, values.candidateUse],
      [t("일회성 추가 비용 원", "One-time KRW"), q.once],
      [metricLabels[0], values.delta],
      [metricLabels[1], values.year],
      ...(term ? [[metricLabels[2], values.term]] : []),
      ...(p95 != null ? [[p95Label + " Mbps", p95]] : []),
    ];
    if (growthCase && future) {
      rows.push(
        [t("연 증가율 %", "Annual growth %"), growthCase.growth],
        [t("검토 기간 개월", "Planning months"), growthCase.months],
        [t("예상 P95 Mbps", "Projected P95 Mbps"), growthCase.projected],
        [t("목표 사용률 %", "Target %"), growthCase.target],
        [
          t("변경 후 예상 사용률 %", "Projected candidate use %"),
          future.candidateUse,
        ],
        [
          t("자료 확인 필요", "Check measurements"),
          growthCase.limited ? t("예", "Yes") : t("아니요", "No"),
        ],
      );
    }
    const csv = rows
      .map((row) =>
        row
          .map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n");
    save(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
      "sme-contract.csv",
    );
  }
  return (
    <details className="contracts">
      <summary>
        <Calculator />
        {name}
      </summary>
      <div className="contractBody">
        <div className="contractChoice">
          <label>
            {t("계약 예시", "Example")}
            <select
              value={example}
              onChange={(e) => apply(e.target.value as Example, term)}
            >
              {(Object.keys(labels) as Example[]).map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("약정 기간", "Commitment")}
            <select
              value={term}
              onChange={(e) => apply(example, Number(e.target.value) as Term)}
            >
              {terms.map((n) => (
                <option key={n} value={n}>
                  {title(n)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p>{scenario[example]}</p>
        <p className="note">
          {ip} · {basis}
        </p>
        <p className="note">{description}</p>
        <div className="contractInputs">
          {field("from", t("현재 속도 (Mbps)", "Current Mbps"))}
          {field("monthly", t("현재 월 합계 (원)", "Current monthly KRW"))}
          {field("to", t("변경 속도 (Mbps)", "Candidate Mbps"))}
          {field("next", t("변경 월 합계 (원)", "Candidate monthly KRW"))}
          {field(
            "once",
            t(
              "설치비·기타 일회성 추가 비용 (원)",
              "Installation and other one-time costs (KRW)",
            ),
          )}
        </div>
        {values ? (
          <>
            {result && Number(q.from) !== result.spec.limit && (
              <small>
                {t("분석 기준 회선 용량", "Analyzed capacity")}{" "}
                {num(result.spec.limit)} Mbps ·{" "}
                {t(
                  "아래 사용률은 예제에 입력한 속도 기준입니다.",
                  "Usage below uses the entered speeds.",
                )}
              </small>
            )}
            {p95 != null && (
              <p className="explain">
                {p95Label} {num(p95)} Mbps · {t("예상 사용률", "Estimated use")}{" "}
                {num(values.currentUse)}% → {num(values.candidateUse)}%
                {(values.currentUse! > 100 || values.candidateUse! > 100) &&
                  t(
                    " · 입력한 용량을 넘는 수요가 있습니다.",
                    " · Demand exceeds a plan’s capacity.",
                  )}
              </p>
            )}
            {growthCase && future && (
              <p className="note">
                {t("검토서 가정 · 연 ", "Review assumptions · annual ")}
                {num(growthCase.growth)}% · {growthCase.months}
                {t("개월 후 변경안 사용률 ", " months · candidate use ")}
                {num(future.candidateUse)}% ·{" "}
                {growthCase.limited
                  ? t("자료 확인 필요", "Verify measurements")
                  : future.candidateUse! > growthCase.target
                    ? t("목표 초과", "Above target")
                    : t("목표 이내", "Within target")}
              </p>
            )}
            <div className="trafficStats" aria-live="polite">
              {[values.delta, values.year, ...(term ? [values.term] : [])].map(
                (v, i) => (
                  <div key={i}>
                    <small>{metricLabels[i]}</small>
                    <strong>{money(v)}</strong>
                  </div>
                ),
              )}
            </div>
            <small>
              {t(
                "월요금이 유지된다는 가정입니다. 기간 차액에 일회성 비용을 한 번 더합니다. 빈 금액은 미정으로 처리합니다.",
                "Assumes unchanged rates. Period differences include one-time costs once. Blank fees remain unknown.",
              )}
            </small>
          </>
        ) : (
          <p className="warn" role="alert">
            {t(
              "속도는 1 이상, 비용은 0 이상인 정수로 입력하세요. 입력 한도는 10억입니다.",
              "Use positive integer speeds and nonnegative whole fees up to one billion.",
            )}
          </p>
        )}
        <div className="row wrap between">
          <small>
            {t(
              "이 화면에서만 계산합니다. 견적은 CSV로 보관하세요.",
              "Inputs are temporary. Export CSV to keep a copy.",
            )}
          </small>
          <div className="row wrap">
            <button
              type="button"
              onClick={() => apply(example, term)}
              disabled={!edited}
            >
              {t("예제 복원", "Reset example")}
            </button>
            <button type="button" onClick={download} disabled={!values}>
              <Download />
              {t("비교표 CSV", "Compare CSV")}
            </button>
          </div>
        </div>
      </div>
    </details>
  );
}
