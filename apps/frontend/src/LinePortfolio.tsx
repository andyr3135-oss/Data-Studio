import { useState, useRef, useEffect } from "react";
import { Download, ChartNoAxesCombined } from "lucide-react";
import {
  api,
  errors,
  formatUsage,
  num,
  save,
  type T,
  type Preview,
  type NetworkMap,
} from "./lib";
import { NetworkColumns, mappingError } from "./NetworkColumns";
import { OperationsReport } from "./OperationsReport";
import {
  compareMonths,
  comparisonCSV,
  decisionLabel,
  type Month,
} from "./monthly";

type Source = { demo: boolean; file: File; preview: Preview; map: NetworkMap };
type Link = { name: string; limit: string; files: Source[] };
const blank = (): Link[] =>
  ["KT", "SK브로드밴드", "LG U+"].map((name) => ({
    name,
    limit: "",
    files: [],
  }));
export function monthlyDemo(index: number) {
  return [1, 2].map((month) => {
    const rows = ["측정 시각,수신 (Mbps),송신 (Mbps)"];
    for (let h = 0; h < 48; h++) {
      const busy = h % 24 >= 9 && h % 24 < 18;
      const base = [100, 500, 1000][index];
      const rx =
        base *
        ((busy ? 0.48 : 0.12) +
          index * 0.08 +
          (month - 1) * (index === 1 ? 0.28 : 0.04) +
          (h % 4) / 100 +
          (h === 10 ? 0.08 : 0));
      const tx = base * ((busy ? 0.18 : 0.08) + (h % 6) / 100 + index * 0.08);
      rows.push(
        "2026-0" +
          month +
          "-0" +
          (1 + Math.floor(h / 24)) +
          " " +
          String(h % 24).padStart(2, "0") +
          ":00," +
          rx.toFixed(2) +
          "," +
          tx.toFixed(2),
      );
    }
    return new File(
      ["\ufeff" + rows.join("\r\n")],
      "demo-" + (index + 1) + "-2026-0" + month + ".csv",
      { type: "text/csv" },
    );
  });
}
export function LinePortfolio({ t, r }: { t: T; r: boolean }) {
  const [links, setLinks] = useState(blank);
  const [engine, setEngine] = useState("Python");
  const [target, setTarget] = useState("80");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<ReturnType<typeof compareMonths>>([]);
  const [month, setMonth] = useState("");
  const example = links.some((l) => l.files.some((f) => f.demo));
  const running = useRef(false);
  const types = [
    t("기업용 인터넷", "Business internet"),
    t("인터넷 전용회선", "Dedicated internet"),
    t("지점 간 전용회선", "Private site link"),
  ];
  const labels = {
    ...errors(t),
    duplicateTime: t(
      "같은 측정 시각이 중복됩니다. 한 회선의 자료만 넣어 주세요.",
      "Duplicate timestamps. Provide one link per file.",
    ),
    duplicateMonth: t(
      "같은 회선의 월이 겹칩니다. 월별로 한 파일만 남겨 주세요.",
      "Overlapping months. Keep one file per month for each link.",
    ),
    months: t(
      "파일 하나에 최대 12개월까지 넣어 주세요.",
      "Use at most 12 months per file.",
    ),
    networktime: t(
      "날짜와 시각 열을 지정하고 시간대와 누락을 확인하세요.",
      "Select timestamps and check time zones and gaps.",
    ),
    sample: t(
      "각 월과 선택 방향마다 유효한 값이 2개 이상 필요합니다.",
      "Each selected direction needs two readings per month.",
    ),
    settings: t(
      "회선명을 서로 다르게 입력하고 용량과 목표 사용률을 확인하세요.",
      "Use unique link names and valid capacity and target values.",
    ),
    files: t(
      "회선당 최대 12개 파일을 선택하세요.",
      "Select up to 12 files per link.",
    ),
    server: t(
      "Data Studio 서버를 최신 버전으로 다시 실행하고 파일을 확인하세요.",
      "Restart the updated Data Studio server and check the files.",
    ),
  } as Record<string, string>;
  function clear() {
    setResults([]);
    setError("");
    setMonth("");
  }
  function patch(i: number, values: Partial<Link>) {
    clear();
    setLinks((old) => old.map((l, j) => (i === j ? { ...l, ...values } : l)));
  }
  async function work(
    task: (progress: (name: string) => void) => Promise<void>,
  ) {
    if (running.current) return;
    running.current = true;
    clear();
    let source = "";
    try {
      await task((name) => {
        source = name;
        setBusy(name);
      });
    } catch (e) {
      setError(
        source + " · " + (labels[(e as Error).message] ?? labels.server),
      );
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  async function add(index: number, files: File[] = []) {
    if (index >= 0 && !files.length) return;
    await work(async (progress) => {
      const next = index < 0 ? blank() : [...links];
      for (const i of index < 0 ? [0, 1, 2] : [index]) {
        const incoming = index < 0 ? monthlyDemo(i) : files;
        const line = next[i];
        const sources = [...line.files];
        progress(line.name);
        if (sources.length + incoming.length > 12) throw Error("files");
        for (const file of incoming) {
          progress(file.name);
          const form = new FormData();
          form.set("file", file);
          const preview: Preview = await api("lines/import", form);
          if (!preview.network) throw Error("server");
          const same = sources.find(
            (x) =>
              JSON.stringify(x.preview.cols) === JSON.stringify(preview.cols),
          );
          sources.push({
            demo: index < 0,
            file,
            preview,
            map: same?.map ?? preview.network.mapping,
          });
        }
        next[i] = {
          ...line,
          files: sources,
          ...(index < 0
            ? {
                name: line.name + " · " + types[i],
                limit: ["100", "500", "1000"][i],
              }
            : {}),
        };
      }
      setLinks(next);
    });
  }
  const active = links.filter((l) => l.files.length);
  async function analyze() {
    await work(async (progress) => {
      const data = [];
      progress(t("분석 조건", "Settings"));
      if (
        !(+target > 0 && +target <= 100) ||
        new Set(active.map((l) => l.name.trim())).size !== active.length
      )
        throw Error("settings");
      for (const line of active) {
        const months: Month[] = [];
        progress(line.name);
        if (!line.name.trim() || !(+line.limit > 0 && +line.limit <= 1e12))
          throw Error("settings");
        for (const source of line.files) {
          progress(line.name + " · " + source.file.name);
          if (source.map.time < 0) throw Error("networktime");
          if (mappingError(source.map, t)) throw Error("network");
          const form = new FormData();
          form.set("file", source.file);
          form.set(
            "options",
            JSON.stringify({
              engine,
              limit: +line.limit,
              target: +target,
              mapping: source.map,
              job: crypto.randomUUID(),
            }),
          );
          const batch: Month[] = await api("lines/import", form);
          if (batch.some((x) => months.some((y) => y.month === x.month)))
            throw Error("duplicateMonth");
          months.push(...batch);
        }
        data.push({ name: line.name.trim(), limit: +line.limit, months });
      }
      setResults(compareMonths(data, +target));
    });
  }
  const shown = results.filter((x) => !month || x.month === month);
  const latest = shown.filter((x) => x.month === shown[0]?.month);
  const header = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (results.length) header.current?.scrollIntoView({ block: "start" });
  }, [results]);
  const monthPicker = (
    <select
      aria-label={t("표시 월", "Display month")}
      value={month}
      onChange={(e) => setMonth(e.target.value)}
    >
      <option value="">{t("전체 월", "All months")}</option>
      {[...new Set(results.map((x) => x.month))].map((m) => (
        <option key={m}>{m}</option>
      ))}
    </select>
  );
  const columns = [
    t("월", "Month"),
    t("회선", "Link"),
    t("용량", "Capacity"),
    t("수신 P95", "RX P95"),
    t("송신 P95", "TX P95"),
    t("최대", "Peak"),
    t("P95 사용률 %", "P95 use %"),
    t("수신 전월비 %", "RX MoM %"),
    t("송신 전월비 %", "TX MoM %"),
    t("검토 용량", "Review Mbps"),
    t("판단", "Decision"),
  ];
  const rows = shown.map((x) => [
    x.month,
    x.name,
    x.limit,
    x.rx?.p95,
    x.tx?.p95,
    x.peak,
    x.use,
    x.rxChange,
    x.txChange,
    x.required,
    decisionLabel(t, x),
  ]);
  function download() {
    const csv = comparisonCSV([
      [
        ...columns,
        t("목표 %", "Target %"),
        t("엔진", "Engine"),
        t("시작", "Start"),
        t("종료", "End"),
        "RX n",
        "TX n",
        "RX above target",
        "TX above target",
        "RX excluded",
        "TX excluded",
        "RX peak",
        "TX peak",
        t("관측 조건 변경", "Sampling changed"),
        t("합성 포함", "Includes demo"),
      ],
      ...rows.map((row, i) => {
        const x = shown[i];
        return [
          ...row,
          +target,
          engine,
          x.start,
          x.end,
          x.rx?.n,
          x.tx?.n,
          x.rx?.above,
          x.tx?.above,
          x.rx?.excluded,
          x.tx?.excluded,
          x.rx?.peak,
          x.tx?.peak,
          Number(x.different),
          Number(example),
        ];
      }),
    ]);
    save(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      "monthly-links.csv",
    );
  }
  return (
    <details className="contracts linkComparison">
      <summary>
        <ChartNoAxesCombined />
        {t(
          "회선 3개 비교 · 월별 파일 재분석",
          "Compare three links · monthly analysis",
        )}
      </summary>
      <div className="contractBody">
        <p>
          {t(
            "한 회선에 월별 파일을 여러 개 추가하세요. 측정 시각으로 월을 구분하며 XLSX는 첫 시트를 사용합니다. 파일과 설정은 이 화면에서만 유지됩니다.",
            "Add monthly files per link. Measurements determine the month. XLSX uses the first sheet. Files and settings last only in this view.",
          )}
        </p>
        <fieldset disabled={!!busy} className="linkSettings">
          <div className="row between wrap">
            {!active.length ? (
              <button type="button" onClick={() => add(-1)}>
                {t(
                  "합성 예제 3회선 · 2개월 불러오기",
                  "Load demo · 3 links, 2 months",
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  clear();
                  setLinks(blank());
                  setTarget("80");
                  setEngine("Python");
                }}
              >
                {t("비교 초기화", "Clear comparison")}
              </button>
            )}
            <label>
              {t("목표 사용률 (%)", "Target (%)")}
              <input
                type="number"
                min="0.01"
                max="100"
                step="any"
                value={target}
                onChange={(e) => {
                  clear();
                  setTarget(e.target.value);
                }}
              />
            </label>
            <label>
              {t("계산 엔진", "Engine")}
              <select
                value={engine}
                onChange={(e) => {
                  clear();
                  setEngine(e.target.value);
                }}
              >
                <option>Python</option>
                {r && <option>R</option>}
              </select>
            </label>
          </div>
          {example && (
            <p className="warn">
              {t(
                "합성 예제 포함 · 매월 첫 이틀만 사용합니다. 통신사명과 속도는 연습용이며 통신사 품질을 나타내지 않습니다.",
                "Includes synthetic data for the first two days of each month. Names and speeds illustrate configurations only.",
              )}
            </p>
          )}
          {links.map((l, i) => (
            <div className="linkSource" key={i}>
              <div className="reviewInputs">
                <label>
                  {t("회선명", "Link")} {i + 1}
                  <input
                    maxLength={60}
                    value={l.name}
                    onChange={(e) => patch(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  {t("계약 용량 (Mbps)", "Capacity (Mbps)")}
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={l.limit}
                    onChange={(e) => patch(i, { limit: e.target.value })}
                  />
                </label>
                <label>
                  {t("월별 CSV · XLSX 추가", "Add CSV or XLSX")}
                  <input
                    type="file"
                    multiple
                    accept=".csv,.xlsx"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      void add(i, files);
                    }}
                  />
                </label>
              </div>
              {l.files.map((s, j) => (
                <div className="linkFile" key={j}>
                  <details>
                    <summary>
                      {s.file.name} · {s.preview.quality.count}{" "}
                      {t("행 · 열 설정", "rows · mapping")}
                    </summary>
                    <NetworkColumns
                      t={t}
                      preview={s.preview}
                      map={s.map}
                      locked={false}
                      change={(map) =>
                        patch(i, {
                          files: l.files.map((f, k) =>
                            k === j ? { ...f, map } : f,
                          ),
                        })
                      }
                    />
                    {l.files.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          patch(i, {
                            files: l.files.map((f) =>
                              JSON.stringify(f.preview.cols) ===
                              JSON.stringify(s.preview.cols)
                                ? { ...f, map: s.map }
                                : f,
                            ),
                          })
                        }
                      >
                        {t(
                          "같은 회선·같은 열의 파일에 설정 적용",
                          "Apply to matching headers on this link",
                        )}
                      </button>
                    )}
                  </details>
                  <button
                    type="button"
                    onClick={() =>
                      patch(i, { files: l.files.filter((_, k) => j !== k) })
                    }
                  >
                    {t("제거", "Remove")}
                  </button>
                </div>
              ))}
            </div>
          ))}
          <button
            className="primary"
            type="button"
            disabled={!active.length}
            onClick={analyze}
          >
            {t("월별 재분석", "Reanalyze monthly files")}
          </button>
        </fieldset>
        {busy && <p role="status">{busy} …</p>}
        {error && (
          <p role="alert" className="warn">
            {error}
          </p>
        )}
        {results.length > 0 && (
          <>
            <div className="row between wrap resultHeader" ref={header}>
              <h3>{t("월별 회선 비교", "Monthly link comparison")} · Mbps</h3>
              <div className="row wrap">
                {monthPicker}
                <button type="button" onClick={download}>
                  <Download />
                  {t("비교 결과 CSV", "Comparison CSV")}
                </button>
                <OperationsReport
                  filter={monthPicker}
                  t={t}
                  rows={shown}
                  names={active.map((l) => l.name.trim())}
                  target={+target}
                  engine={engine}
                  example={example}
                />
              </div>
            </div>
            <div className="trafficStats" aria-live="polite">
              <div>
                <small>
                  {latest[0].month} · {t("분석 회선", "Links")}
                </small>
                <strong>{latest.length}</strong>
              </div>
              <div>
                <small>
                  {t("목표 이상 · P95", "At or above target · P95")}
                </small>
                <strong>{latest.filter((x) => x.atTarget).length}</strong>
              </div>
              <div>
                <small>{t("최고 사용률 · P95", "Highest use · P95")}</small>
                <strong>
                  {latest[0].name} · {formatUsage(latest[0].use, +target)}%
                </strong>
              </div>
            </div>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((v, j) => (
                        <td
                          key={j}
                          className={
                            j === 6 && shown[i].atTarget ? "overRate" : ""
                          }
                        >
                          {j === 6
                            ? formatUsage(shown[i].use, +target)
                            : typeof v === "string"
                              ? v
                              : num(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small>
              {t(
                "월별 P95 사용률이 높은 순서입니다. 방향별 P95와 최대치는 각각 높은 쪽을 사용합니다. 검토 용량은 P95 ÷ 목표 비율과 최대치 중 큰 값을 올림합니다. 전월비는 직전 달의 같은 방향 P95와 비교하며 기준이 없거나 0이면 생략합니다.",
                "Sorted by monthly P95 utilization. Use the higher directional P95 and peak independently. Review capacity rounds up the larger of P95 / target ratio and peak. Changes use the preceding calendar month for each direction, excluding missing or zero baselines.",
              )}
            </small>
            <details>
              <summary>
                {t("관측 기간과 표본 확인", "Coverage and samples")}
              </summary>
              {shown.map((x, i) => (
                <p key={i}>
                  {x.name} · {x.start} – {x.end} · RX {x.rx?.n ?? "—"} / TX{" "}
                  {x.tx?.n ?? "—"} ·{" "}
                  {x.regular
                    ? num(x.step) + " s"
                    : t("간격 불규칙", "Irregular")}
                  {x.different &&
                    t(
                      " · 전월과 측정 조건 다름",
                      " · Sampling differs from prior month",
                    )}
                </p>
              ))}
            </details>
            <small>
              {t(
                "부분 월과 측정 간격이 다른 자료는 해석에 주의하세요. 표본 10개 미만, 제외값, 불규칙 간격 또는 계약 용량 초과 시 자료 확인이 필요합니다.",
                "Check partial months and differing intervals. Check data for fewer than 10 samples, exclusions, uneven intervals or peaks beyond capacity.",
              )}
            </small>
          </>
        )}
      </div>
    </details>
  );
}
