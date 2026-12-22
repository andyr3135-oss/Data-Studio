import { useRef, useState } from "react";
import { ClipboardList, Download } from "lucide-react";
import { num, save, type Result, type T } from "./lib";
import { directionName } from "./TrafficReview";
import { ContractExamples } from "./ContractExamples";
import {
  initialAssumptions,
  reviewCapacity,
  type Assessment,
  type Assumptions,
} from "./capacityReview";

function decision(t: T, r: Assessment) {
  return {
    verify: t("자료 확인 후 판단", "Verify measurements first"),
    upgrade: t("증설 검토 권장", "Review an upgrade now"),
    plan: t("기간 내 증설 준비", "Plan for growth"),
    peaks: t("피크 원인 우선 점검", "Investigate peaks first"),
    hold: t("현 용량 유지 검토", "Retain current capacity"),
  }[r.status];
}

const mb = (v: number) => num(v) + " Mbps";

export function ReviewBody({
  record,
  r,
  t,
}: {
  record: Result;
  r: Assessment;
  t: T;
}) {
  const a = record.result;
  const { p95, target, threshold, limit, growth, months, quality: q } = r;
  const projected = r.projected;
  const times =
    a.traffic && ["regular", "irregular"].includes(a.traffic.timeStatus)
      ? a.traffic.labels
      : undefined;
  const end = times?.at(-1);
  function monthLabel(month: number) {
    const offset =
      num(month) + t("개월 후", month === 1 ? " month later" : " months later");
    const stamp = end?.match(/^(\d{4})-(\d{2})-/);
    if (!stamp || a.traffic?.timeStatus !== "regular") return offset;
    const index = Number(stamp[1]) * 12 + Number(stamp[2]) - 1 + month;
    return (
      offset +
      " (" +
      Math.floor(index / 12) +
      "-" +
      String((index % 12) + 1).padStart(2, "0") +
      ")"
    );
  }
  const when = (month: number | null) =>
    month === 0
      ? t("이미 도달", "Already reached")
      : month == null
        ? growth == null
          ? t("증가율 입력 필요", "Enter growth")
          : t("가정상 미도달", "Not reached under assumptions")
        : !Number.isFinite(month)
          ? t("120개월 이내 미도달", "Beyond 120 months")
          : monthLabel(month);
  const margin = (x: number | null) =>
    x == null
      ? "—"
      : x < 0
        ? num(-x) + t(" 부족", " short")
        : num(x) + t(" 여유", " spare");
  const cases = [
    t("예비 장애 · 주 회선만", "Backup down · primary only"),
    t("주 장애 · 예비만", "Primary down · backup only"),
    t("일부 장애 · 잔여 용량", "Partial loss · residual"),
    t("모든 경로 단절", "All paths down"),
  ];
  const qualityNotes = [
    q.mismatch &&
      t(
        "최대치가 회선 용량보다 큽니다. 단위와 계약 속도, 여러 회선의 합산 여부를 확인하세요.",
        "Peak exceeds line rate. Check units, line speed and aggregation.",
      ),
    q.small &&
      t(
        "표본이 10개 미만인 방향이 있습니다.",
        "A direction has fewer than 10 samples.",
      ),
    q.gaps &&
      t(
        "제외된 표본과 누락을 확인하세요.",
        "Check missing and excluded readings.",
      ),
    q.spacing &&
      t(
        "시각 순서와 관측 간격을 확인하세요.",
        "Check time order and sampling intervals.",
      ),
    q.peer &&
      t(
        "반대 방향 측정값을 사용할 수 없습니다.",
        "Opposite direction unavailable.",
      ),
  ].filter(Boolean);
  const repeated = r.streams
    .filter((d) => d.hours.length)
    .map(
      (d) =>
        directionName(t, d.key) +
        " " +
        d.hours.map((h) => String(h).padStart(2, "0") + ":00").join(", "),
    )
    .join(" · ");
  const reason = {
    verify: t(
      "표본과 설정을 확인한 후 다시 분석하세요. 아래 수치는 참고용입니다.",
      "Recheck inputs and rerun. Treat the calculations below as provisional.",
    ),
    upgrade: t(
      "현재 P95가 목표선에 도달했습니다. 반복 부하를 줄인 뒤에도 유지되면 증설 견적을 비교하세요.",
      "P95 has reached the target. Compare quotes if it persists after rescheduling recurring loads.",
    ),
    plan: t(
      "현재 P95는 목표 미만이지만 입력한 기간 안에 목표에 도달합니다. 개통 소요 기간을 확인하세요.",
      "P95 is below target now but reaches it within the planning period. Check lead times.",
    ),
    peaks: t(
      "P95는 목표 미만입니다. 최대치만으로 증설을 결정하기 전에 초과 구간의 업무 영향을 확인하세요.",
      "P95 is below target. Check service impact during peaks before upgrading.",
    ),
    hold: t(
      "측정 범위에서 최대치도 목표 미만입니다. 현재 자료만으로는 증설 근거가 약합니다.",
      "Even the peak is below target. The observations give little reason to upgrade now.",
    ),
  }[r.status];
  return (
    <article className="reviewBody">
      <p className="meta">
        Data Studio · {a.engine} {a.version} · {t("자료 버전", "Revision")}{" "}
        {record.revision} · {t("분석", "Run")} #{record.id}
        {times && end ? (
          <>
            <br />
            {t("관측 기간", "Observation window")} · {times[0]} – {end}
          </>
        ) : (
          <>
            <br />
            {t(
              "관측 기간 미확인 · 동일 간격 가정",
              "Dates unavailable · assumes regular spacing",
            )}
          </>
        )}
      </p>
      <section>
        <h3>{t("1. 현재 회선 적정성", "1. Current capacity")}</h3>
        <div className="trafficStats">
          <div>
            <small>{t("현재 회선", "Line rate")}</small>
            <strong>{mb(limit)}</strong>
          </div>
          <div>
            <small>{t("P95 사용률", "P95 use")}</small>
            <strong>{num((100 * p95) / limit)}%</strong>
          </div>
          <div>
            <small>{t("목표 사용률", "Target use")}</small>
            <strong>{num(target)}%</strong>
          </div>
        </div>
        <p>
          {r.targetMonth === 0
            ? t("P95가 목표 이상입니다.", "P95 meets or exceeds the threshold.")
            : r.peakAtTarget
              ? t("피크가 목표 이상입니다.", "Peak reaches the threshold.")
              : t(
                  "관측 범위에서 목표 미만입니다.",
                  "Below target in this sample.",
                )}{" "}
          {r.streams.length > 1
            ? t(
                "수신과 송신 중 지표별로 높은 값을 사용합니다.",
                "Each metric uses the higher direction.",
              )
            : t("한 방향만 평가했습니다.", "Only one direction evaluated.")}
        </p>
        {r.streams.map((d) => (
          <p className="meta" key={d.key}>
            {directionName(t, d.key)} · P95 {mb(d.p95)} · {t("최대", "Peak")}{" "}
            {mb(d.peak)} · {t("목표 초과", "Over target")} {d.above ?? "—"} /{" "}
            {d.n} · {t("제외", "Excluded")} {d.excluded}
          </p>
        ))}
      </section>
      <section>
        <h3>
          {t(
            "2. 증설 필요 여부와 판단 근거",
            "2. Upgrade decision and evidence",
          )}
        </h3>
        <p>
          <strong>{decision(t, r)}</strong> · {reason}
        </p>
        {repeated && (
          <p>
            {t(
              "이틀 이상 목표를 초과한 시간대",
              "Above target on at least two dates",
            )}{" "}
            · {repeated}
          </p>
        )}
        {r.limited && <p className="warn">{qualityNotes.join(" ")}</p>}
      </section>
      <section>
        <h3>{t("3. 권장 검토 대역폭", "3. Capacity to evaluate")}</h3>
        <p>
          <strong>
            {r.recommended
              ? mb(r.recommended) + t(" 이상", " or more")
              : t("수요 확인 필요", "Check demand")}
          </strong>{" "}
          ·{" "}
          {projected == null
            ? t("현재 P95", "Current P95")
            : months + t("개월 후 P95", " months · P95")}{" "}
          {mb(projected ?? p95)} ÷ {num(target)}% = {mb(r.need)}
        </p>
        <p className="note">
          {t(
            "목표 사용률에 필요한 용량과 관측 최대치 중 큰 값을 1 Mbps 단위로 올림합니다. 상품 속도와 실제 처리량을 대조하세요.",
            "Round up the larger of target-based capacity and observed peak to whole Mbps. Check offered rates and effective throughput.",
          )}
        </p>
      </section>
      <section>
        <h3>
          {t("4. 예상 한계 도달 시점", "4. Estimated time to thresholds")}
        </h3>
        <p>
          {t("목표선", "Target")} {mb(threshold)} ·{" "}
          <strong>{when(r.targetMonth)}</strong>
          <br />
          {t("회선 한계", "Line rate")} {mb(limit)} ·{" "}
          <strong>{when(r.fullMonth)}</strong>
        </p>
        <p className="note">
          {growth == null
            ? t(
                "연 증가율 미입력으로 현재 P95만 평가합니다.",
                "Growth unspecified. Only current P95 assessed.",
              )
            : t("연 증가율 ", "Annual growth ") +
              num(growth) +
              "% · " +
              months +
              t(
                "개월 검토. 현재 P95 × (1 + 연 증가율)^(개월 ÷ 12)로 계산한 최초 도달 월입니다.",
                " months planned. First crossing from current P95 × (1 + annual rate)^(months ÷ 12).",
              )}{" "}
          {t(
            "관측 자료에서 증가율을 추정하지 않습니다.",
            "Growth is a user assumption.",
          )}
        </p>
      </section>
      <section>
        <h3>
          {t("5. 장애 상황별 수용 가능 용량", "5. Capacity during failures")} ·
          Mbps
        </h3>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  t("상황", "Scenario"),
                  t("가용", "Available"),
                  t("목표 내 수용", "At target"),
                  t("P95 대비", "vs P95"),
                  t("최대 대비", "vs peak"),
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.scenarios.map((s, i) => (
                <tr key={i}>
                  <td>{cases[i]}</td>
                  <td>
                    {s.capacity == null
                      ? t("미입력", "Unknown")
                      : num(s.capacity)}
                  </td>
                  <td>{num(s.safe)}</td>
                  {[s.spare, s.peakSpare].map((v, j) => (
                    <td
                      className={v != null && v < 0 ? "overRate" : ""}
                      key={j}
                    >
                      {margin(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          {t(
            "주 회선과 대기 회선을 가정합니다. 목표 내 수용량은 가용 용량 × 목표 사용률입니다. 여유와 부족은 가용 용량에서 관측 부하를 뺀 값입니다. 전환 성공과 서비스 품질은 별도 확인하세요.",
            "Assumes active and standby paths. At target = available × target ratio. Margins subtract observed loads from available capacity. Verify failover and service quality separately.",
          )}
        </p>
      </section>
      <section>
        <h3>{t("6. 증설 전 선행 검토 사항", "6. Checks before upgrading")}</h3>
        <ul>
          <li>
            {t(
              "업무 피크와 월말을 포함한 표본인지 확인하고 누락·수집 간격·방향별 단위를 검토하세요.",
              "Check coverage of busy days and month-end, gaps, sampling intervals and directional units.",
            )}
          </li>
          <li>
            {t(
              "초과 시각의 지연·손실과 장비 처리량, 포트 협상 속도, 내부망 부하를 대조해 병목을 구분하세요.",
              "Compare delay, loss, device throughput, negotiated port speeds and LAN load at peak times.",
            )}
          </li>
          <li>
            {t(
              "약정 잔여 기간, 위약금·설치비, 개통 일정과 예비 경로 전환 시험 결과를 확인하세요.",
              "Check remaining term, penalties, installation costs, lead time and failover test results.",
            )}
          </li>
        </ul>
      </section>
      <section>
        <h3>{t("7. 증설 외 운영 개선 대안", "7. Operational alternatives")}</h3>
        <ul>
          <li>
            {r.repeated
              ? t(
                  "위 반복 시간대에 백업·동기화가 겹치면 비혼잡 시간으로 분산한 뒤 같은 시간대의 초과 일수를 비교하세요.",
                  "If backups overlap the recurring hours above, stagger jobs and compare days over target for those hours.",
                )
              : t(
                  "최대치 시각에 대량 전송이 집중됐는지 확인하고 예약 전송을 나눠 최대치 변화를 비교하세요.",
                  "Check bulk transfers at the peak. Stagger scheduled jobs and compare peaks.",
                )}
          </li>
          <li>
            {t(
              "회의·업무 트래픽을 우선 처리하는 정책을 시험하고 동일 조건에서 지연과 P95를 다시 비교하세요.",
              "Trial prioritization of meetings and essential traffic. Recheck latency and P95 under comparable load.",
            )}
          </li>
          {r.scenarios[1].spare == null ? (
            <li>
              {t(
                "예비 경로의 실제 가용 용량과 필수 업무 대역폭을 먼저 확인하세요.",
                "Measure available backup throughput and essential load.",
              )}
            </li>
          ) : (
            r.scenarios[1].peakSpare! < 0 && (
              <li>
                {t(
                  "예비 경로가 최대 부하를 수용하지 못합니다. 장애 시 중단할 비필수 작업과 필수 업무의 최소 대역폭을 정하세요.",
                  "Backup cannot carry peak load. Identify jobs to pause and minimum capacity for critical services.",
                )}
              </li>
            )
          )}
        </ul>
      </section>
    </article>
  );
}

// The React-rendered report supplies escaped values and locally controlled structure.
function reportDocument(
  t: T,
  article: string,
  kind: "executive" | "engineering",
) {
  const executive = kind === "executive";
  const titleText = executive
    ? t("경영진용 회선 증설 요약", "Executive summary · Link capacity")
    : t(
        "네트워크 엔지니어용 상세 기술 보고서",
        "Engineering report · Link capacity",
      );
  let count = 0;
  const body = executive
    ? article.replace(/<section>[\s\S]*?<\/section>/g, (section) =>
        ++count <= 5 ? section : "",
      )
    : article;
  return `<!doctype html><html lang="${t("ko", "en")}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${titleText}</title>
<style>
@page{size:A4 portrait;margin:12mm}body{max-width:860px;margin:auto;padding:4%;font:14px/1.5 "Segoe UI","Malgun Gothic",sans-serif;color:#182037}
h1{font-size:22px;margin:0}h3{font-size:15px;margin:0 0 5px;color:#3945b0}
section{border-top:1px solid #cbd1e4;padding:8px 0;break-inside:avoid}p,ul{margin:3px 0}ul{padding-left:18px}
small,.meta,.note{font-size:11px;color:#495671}.meta{margin-bottom:8px}
.trafficStats{display:flex;gap:5%;flex-wrap:wrap}.trafficStats strong{display:block;font-size:17px}
.scroll{overflow:visible}table{width:100%;font-size:11px;border-collapse:collapse;font-variant-numeric:tabular-nums}
td,th{text-align:right;padding:4px;border-bottom:1px solid #dce0ee}td:first-child,th:first-child{text-align:left}
.overRate,.warn{color:#914500;font-weight:600}

.summary .reviewBody>p.meta{font-size:9px;margin:0 0 2px}.summary .reviewBody section{padding:4px 0;border-top:1px solid #dce0ee}.summary .reviewBody section h3{font-size:11px;margin:0 0 2px}.summary .reviewBody section p{font-size:10px;line-height:1.3}.summary .reviewBody .trafficStats{gap:4%;padding:5px 8px}.summary .reviewBody .trafficStats strong{font-size:13px}.summary .reviewBody .meta,.summary .reviewBody .note{font-size:9px}.summary .reviewBody section:nth-of-type(5) table{font-size:9px}.summary .reviewBody section:nth-of-type(5) th,.summary .reviewBody section:nth-of-type(5) td{padding:2px}.summary h1{font-size:17px}.summary .reviewBody section{break-inside:avoid}.summary .reviewBody ul{font-size:9px}.summary .overRate{font-size:9px}
@media print{body{padding:0;font-size:10pt}section{padding:6px 0}}
</style></head><body class="${kind === "executive" ? "summary" : "engineering"}"><h1>${titleText}</h1>${body}</body></html>`;
}

export function printableReview(t: T, article: string) {
  return reportDocument(t, article, "engineering");
}
export function printableExecutive(t: T, article: string) {
  return reportDocument(t, article, "executive");
}

export function LineReview({ record, t }: { record: Result; t: T }) {
  const [input, setInput] = useState(initialAssumptions);
  const body = useRef<HTMLDivElement>(null);
  const r = reviewCapacity(record.result, input);
  function field(k: keyof Assumptions, label: string, placeholder: string) {
    return (
      <label>
        {label}
        <input
          inputMode={k === "months" ? "numeric" : "decimal"}
          value={input[k]}
          maxLength={18}
          placeholder={placeholder}
          onChange={(event) => setInput({ ...input, [k]: event.target.value })}
        />
      </label>
    );
  }
  function download(kind: "executive" | "engineering") {
    if (!body.current || !r) return;
    const make = kind === "executive" ? printableExecutive : printableReview;
    const filename =
      kind === "executive"
        ? "capacity-executive-summary.html"
        : "capacity-engineering-report.html";
    save(
      new Blob([make(t, body.current.innerHTML)], {
        type: "text/html;charset=utf-8",
      }),
      filename,
    );
  }
  return (
    <>
      <details className="contracts lineReview">
        <summary>
          <ClipboardList />
          {t("회선 증설 검토서", "Link capacity review")}
          {r && <span>{decision(t, r)}</span>}
        </summary>
        <div className="contractBody">
          <div className="reviewInputs">
            {field(
              "growth",
              t("연 트래픽 증가율 (%)", "Annual traffic growth (%)"),
              "0–100",
            )}
            {field("months", t("검토 기간 (개월)", "Planning months"), "1–120")}
            {field(
              "backup",
              t("예비 회선 가용량 (Mbps)", "Available backup (Mbps)"),
              t("없으면 0", "0 if none"),
            )}
            {field(
              "degraded",
              t("일부 장애 시 잔여량 (Mbps)", "Residual capacity (Mbps)"),
              t("장애 후 가용 합계", "Total after loss"),
            )}
          </div>
          <small>
            {t(
              "증가율과 장애 시 가용량은 선택 입력입니다. 빈칸은 미정입니다. 가정은 화면을 나가면 초기화되며 저장 시 관측 시각이 포함됩니다.",
              "Growth and failure capacities are optional. Blanks stay unknown. Inputs reset on exit. Saved reviews include timestamps.",
            )}
          </small>
          <div className="row between wrap">
            <button type="button" onClick={() => setInput(initialAssumptions)}>
              {t("가정 초기화", "Reset assumptions")}
            </button>
            <div className="row wrap">
              <button
                type="button"
                disabled={!r}
                onClick={() => download("executive")}
              >
                <Download />
                {t("경영진용 1페이지 요약", "Executive · 1-page summary")}
              </button>
              <button
                type="button"
                disabled={!r}
                onClick={() => download("engineering")}
              >
                <Download />
                {t("엔지니어 상세 기술 보고서", "Engineer · detailed report")}
              </button>
            </div>
          </div>
          {r ? (
            <div ref={body}>
              <ReviewBody record={record} r={r} t={t} />
            </div>
          ) : (
            <p role="alert" className="warn">
              {t(
                "연 증가율 0~100%, 검토 기간 1~120개월(정수), 가용량 0~1조 Mbps를 확인하세요. 숫자는 쉼표 없이 입력하세요.",
                "Check annual growth (0–100%), whole months (1–120), and capacity (0–1 trillion Mbps). Omit commas.",
              )}
            </p>
          )}
        </div>
      </details>
      <ContractExamples
        t={t}
        result={record.result}
        growthCase={r?.projected != null ? r : undefined}
      />
    </>
  );
}
