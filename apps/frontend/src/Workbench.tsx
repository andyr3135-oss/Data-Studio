import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { executiveReport } from "./report";
import {
  ArrowRight,
  Braces,
  BookOpen,
  Check,
  Compass,
  Lightbulb,
  ListChecks,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  ChartScatter,
  CircleAlert,
  CircleCheck,
  ClipboardCopy,
  Download,
  FileText,
  Info,
  LoaderCircle,
  Play,
  Printer,
  Sparkles,
  SquareTerminal,
  TriangleAlert,
  Variable,
  X,
} from "lucide-react";
import { api, errors, kinds, save, type T, type Workspace } from "./lib";
import {
  PHASES,
  areaLabel,
  deductionLabel,
  destination,
  doneText,
  findingEvidence,
  findingTitle,
  fmt,
  healthLabel,
  phaseLabel,
  pyScript,
  rScript,
  reportHTML,
  severityLabel,
  solutionText,
  transcript,
  type Brief,
  type Diagnosis,
  type Run,
  type Severity,
  esc,
} from "./diagnosis";
import {
  HORIZONS,
  KINDS,
  actionText,
  guessPolarity,
  headline,
  horizonLabel,
  itemText,
  kindLabel,
  polarityLabel,
  readout,
  readoutHTML,
  type Kind,
  type Polarity,
  type Readout,
} from "./readout";

const KIND_ICON: Record<Kind, typeof Info> = {
  strength: TrendingUp,
  weakness: TrendingDown,
  opportunity: Lightbulb,
  risk: ShieldAlert,
  note: Info,
};
// Readout codes the local model may phrase. Each maps to a fixed, digit-free statement.
const BUSINESS: Record<string, string> = {
  trendGood: "bzGrowth", trendBad: "bzDecline", groupBest: "bzBest", groupWorst: "bzGap",
  concentration: "bzConcentration", volatile: "bzVolatile", lever: "bzLever", drag: "bzDrag",
};

function Conclusion({ r, cols, t, polarity, setPolarity, measures, network, briefCard, onReport }: {
  onReport: () => void;
  r: Readout;
  cols: string[];
  t: T;
  polarity: Record<number, Polarity>;
  setPolarity: (i: number, p: Polarity) => void;
  measures: number[];
  network: number[];
  briefCard: ReactNode;
}) {
  const kinds = kindLabel(t), horizons = horizonLabel(t), pols = polarityLabel(t);
  const notes = r.items.filter((i) => i.kind === "note");
  return (
    <div className="conclusion">
      <section className="headline panel">
        <Compass />
        <div>
          <small>{t("한 줄 결론", "In one line")}</small>
          <p>{headline(r, cols, t)}</p>
        </div>
        <button className="primary large" onClick={onReport}>
          <BookOpen />
          {t("보고서 보기", "View report")}
        </button>
      </section>
      {briefCard}
      <section className="panel directions">
        <div>
          <b>{t("판단 기준", "What counts as good")}</b>
          <span className="muted">{t("숫자 열마다 높을수록 좋은지 낮을수록 좋은지 고르면 강점·약점이 다시 분류됩니다. 열 이름으로 먼저 추정했습니다.", "Choose for each measure whether higher or lower is better. Guessed from the column name.")}</span>
        </div>
        <ul>
          {measures.map((i) => (
            <li key={i}>
              <span title={cols[i]}>{cols[i]}</span>
              <select
                aria-label={t(`${cols[i]} 판단 기준`, `${cols[i]} direction`)}
                value={polarity[i] ?? guessPolarity(cols[i] ?? "", network.includes(i))}
                onChange={(e) => setPolarity(i, e.target.value as Polarity)}
              >
                {(["up", "down", "none"] as Polarity[]).map((p) => <option key={p} value={p}>{pols[p]}</option>)}
              </select>
            </li>
          ))}
        </ul>
      </section>
      <div className="swot">
        {KINDS.map((k) => {
          const Icon = KIND_ICON[k];
          const list = r.items.filter((i) => i.kind === k);
          return (
            <section key={k} className={"panel kind " + k} aria-label={kinds[k][0]}>
              <header>
                <span className="badge"><Icon /></span>
                <div><h2>{kinds[k][0]}<b>{list.length}</b></h2><small>{kinds[k][1]}</small></div>
              </header>
              {list.length ? (
                <ul>
                  {list.map((i, n) => {
                    const x = itemText(i, cols, t);
                    return <li key={n}><b>{x.title}</b><p>{x.body}</p></li>;
                  })}
                </ul>
              ) : (
                <p className="empty">{t("이 자료에서는 뚜렷하게 보이지 않습니다.", "Nothing clear in this data.")}</p>
              )}
            </section>
          );
        })}
      </div>
      <section className="panel actionPlan">
        <header className="row between">
          <h2><ListChecks />{t("실행 계획", "Action plan")}</h2>
          <span className="muted">{t("목표는 현재 자료에서 계산한 제안값입니다.", "Targets are suggestions computed from this data.")}</span>
        </header>
        <div className="horizons">
          {HORIZONS.map((h) => {
            const list = r.actions.filter((a) => a.horizon === h);
            if (!list.length) return null;
            return (
              <div key={h} className={"horizon " + h}>
                <h3>{horizons[h][0]}<small>{horizons[h][1]}</small></h3>
                <ol>
                  {list.map((a, n) => {
                    const x = actionText(a, cols, t);
                    return (
                      <li key={n}>
                        <b>{x.task}</b>
                        <dl>
                          <dt>{t("목표", "Target")}</dt><dd>{x.target}</dd>
                          <dt>{t("확인", "Check")}</dt><dd>{x.check}</dd>
                        </dl>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </section>
      {notes.length > 0 && (
        <details className="panel notes">
          <summary>{kinds.note[0]} {notes.length} · {kinds.note[1]}</summary>
          <ul>
            {notes.map((i, n) => { const x = itemText(i, cols, t); return <li key={n}><b>{x.title}</b><p>{x.body}</p></li>; })}
          </ul>
        </details>
      )}
    </div>
  );
}

const ICON: Record<Severity, typeof Info> = {
  critical: CircleAlert,
  warning: TriangleAlert,
  info: Info,
  good: CircleCheck,
};

function Bars({ items, label }: { items: [string, number][]; label: string }) {
  const max = Math.max(...items.map(([, v]) => v), 0) || 1;
  const min = Math.min(...items.map(([, v]) => v), 0);
  const span = max - min || 1;
  const w = 640, h = 260, pad = 36, bw = (w - pad * 2) / Math.max(items.length, 1);
  const y = (v: number) => h - pad - ((v - min) / span) * (h - pad * 2);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="plotSvg">
      <line x1={pad} x2={w - pad} y1={y(0)} y2={y(0)} className="axis" />
      <text x={pad - 6} y={y(max) + 4} textAnchor="end" className="tick">{fmt(max, 3)}</text>
      {min < 0 && <text x={pad - 6} y={y(min) + 4} textAnchor="end" className="tick">{fmt(min, 3)}</text>}
      {items.map(([name, v], i) => (
        <g key={i}>
          <rect x={pad + i * bw + bw * 0.12} width={bw * 0.76} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={3} className="bar">
            <title>{`${name}: ${fmt(v)}`}</title>
          </rect>
          {(items.length <= 12 || i % Math.ceil(items.length / 8) === 0) && (
            <text x={pad + i * bw + bw / 2} y={h - pad + 16} textAnchor="middle" className="tick">
              {String(name).length > 10 ? String(name).slice(0, 9) + "…" : name}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

function Scatter({ points, label, xName, yName }: { points: [number, number][]; label: string; xName: string; yName: string }) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = 640, h = 260, pad = 40;
  const sx = (v: number) => pad + ((v - x0) / (x1 - x0 || 1)) * (w - pad * 2);
  const sy = (v: number) => h - pad - ((v - y0) / (y1 - y0 || 1)) * (h - pad * 2);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} className="plotSvg">
      <line x1={pad} x2={w - pad} y1={h - pad} y2={h - pad} className="axis" />
      <line x1={pad} x2={pad} y1={pad} y2={h - pad} className="axis" />
      {points.map(([a, b], i) => (
        <circle key={i} cx={sx(a)} cy={sy(b)} r={3.2} className="dot" />
      ))}
      <text x={pad} y={h - pad + 16} className="tick">{fmt(x0, 3)}</text>
      <text x={w - pad} y={h - pad + 16} textAnchor="end" className="tick">{fmt(x1, 3)}</text>
      <text x={pad - 6} y={sy(y1) + 4} textAnchor="end" className="tick">{fmt(y1, 3)}</text>
      <text x={pad - 6} y={sy(y0) + 4} textAnchor="end" className="tick">{fmt(y0, 3)}</text>
      <text x={w / 2} y={h - 6} textAnchor="middle" className="axisName">{xName}</text>
      <text x={12} y={h / 2} textAnchor="middle" className="axisName" transform={`rotate(-90 12 ${h / 2})`}>{yName}</text>
    </svg>
  );
}

function Plot({ run, cols, t }: { run: Run | undefined; cols: string[]; t: T }) {
  if (!run) return <p className="muted">{t("콘솔에서 결과를 선택하면 그래프가 표시됩니다.", "Select a console entry to plot it.")}</p>;
  const [x, y] = (run.columns ?? []).map((i) => cols[i] ?? "");
  if (run.method === "summary" && run.points)
    return <Bars items={run.points.map(([a, b]) => [String(a), Number(b)])} label={t(`${x} 분포 막대그래프`, `Histogram of ${x}`)} />;
  if (run.method === "correlation" && run.points)
    return <Scatter points={run.points.map(([a, b]) => [Number(a), Number(b)])} xName={x} yName={y} label={t(`${x}와 ${y} 산점도`, `${x} vs ${y} scatter`)} />;
  if (run.method === "anova" && run.points)
    return <Bars items={run.points.map(([a, b]) => [String(a), Number(b)])} label={t(`${y}별 ${x} 평균`, `${x} mean by ${y}`)} />;
  if (run.method === "trend" && run.early && run.late)
    return <Bars items={[[`${run.early.start}~`, run.early.mean], [`${run.late.start}~`, run.late.mean]]} label={t(`${x} 전반·후반 평균`, `${x} earlier vs later mean`)} />;
  if (run.method === "screen" && run.pairs)
    return <Bars items={run.pairs.map((p) => [`${cols[p.x]}~${cols[p.y]}`, p.r])} label={t("숫자 열 쌍의 피어슨 r", "Pearson r by pair")} />;
  return null;
}

export function Workbench({
  w, t, lang, r, go, recommend, autorun = false, started,
}: {
  autorun?: boolean;
  started?: () => void;
  w: Workspace;
  t: T;
  lang: string;
  r: boolean;
  go: (page: string) => void;
  recommend: (index: number, method: string, y?: number) => void;
}) {
  const [engine, setEngine] = useState<"R" | "Python">(r ? "R" : "Python");
  const [d, setD] = useState<Diagnosis | null>(null);
  const [state, setState] = useState<"" | "running" | "brief">("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"R" | "Python">("R");
  const [picked, pick] = useState(0);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefError, setBriefError] = useState("");
  const [done, mark] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<"conclusion" | "check" | "bench">("conclusion");
  // The guided pipeline: data → statistics → AI interpretation → report.
  const [pipeline, setPipeline] = useState<null | "stats" | "ai" | "done">(null);
  const [created, setCreated] = useState(() => new Date());
  const autoBrief = useRef(false);
  const preview = useRef<HTMLDialogElement>(null);
  const [previewing, setPreviewing] = useState(false);
  const store = `ds-polarity-${w.id}`;
  const [named, setNamed] = useState<Record<string, Polarity>>(() => {
    try {
      return JSON.parse(localStorage.getItem(store) ?? "{}");
    } catch {
      return {};
    }
  });
  const job = useRef("");
  const consoleEnd = useRef<HTMLDivElement>(null);
  const cols = w.cols;
  const sev = severityLabel(t), area = areaLabel(t), phases = phaseLabel(t), ded = deductionLabel(t);
  const stale = !!d && d.rev !== w.head;
  const file = `data-${w.id}.csv`;
  const entries = useMemo(() => (d ? transcript(d, cols, t) : []), [d, cols, t]);
  const script = useMemo(() => (d ? (tab === "R" ? rScript : pyScript)(d, cols, file, t) : ""), [d, tab, cols, file, t]);
  const polarity = useMemo(() => {
    const out: Record<number, Polarity> = {};
    cols.forEach((name, i) => { if (named[name]) out[i] = named[name]; });
    return out;
  }, [named, cols]);
  const ro = useMemo(() => (d ? readout(d, cols, polarity) : null), [d, cols, polarity]);
  function setPolarity(i: number, p: Polarity) {
    const next = { ...named, [cols[i]]: p };
    setNamed(next);
    localStorage.setItem(store, JSON.stringify(next));
  }
  const counts = useMemo(() => {
    const c: Record<Severity, number> = { critical: 0, warning: 0, info: 0, good: 0 };
    d?.findings.forEach((f) => c[f.severity]++);
    return c;
  }, [d]);

  useEffect(() => {
    consoleEnd.current?.scrollIntoView({ block: "nearest" });
  }, [entries.length]);

  async function diagnose() {
    setError("");
    setBrief(null);
    setBriefError("");
    setState("running");
    job.current = crypto.randomUUID();
    try {
      const out: Diagnosis = await api(`projects/${w.id}/diagnose`, { rev: w.head, engine, job: job.current });
      setD(out);
      setCreated(new Date());
      mark({});
      pick(Math.max(0, out.runs.findIndex((x) => x.method !== "screen")));
      setView("conclusion");
    } catch (e) {
      const code = (e as Error).message;
      autoBrief.current = false;
      setPipeline(null);
      setError(
        {
          slow: errors(t).slow,
          offline: errors(t).offline,
          cancelled: t("진단을 취소했습니다.", "Review cancelled."),
          busy: t("다른 분석이 진행 중입니다. 끝난 뒤 다시 실행하세요.", "Another analysis is running."),
          stale: t("작업표가 바뀌었습니다. 다시 실행하세요.", "The table changed. Run again."),
          engine: t("엔진 계산에 실패했습니다. R 또는 Python 설치를 확인하세요.", "The engine failed. Check R or Python."),
        }[code] ?? t("진단을 완료하지 못했습니다.", "The review did not complete."),
      );
    } finally {
      setState("");
      job.current = "";
    }
  }
  async function summarize() {
    if (!d) return;
    const business = (ro?.items ?? []).map((i) => BUSINESS[i.code]).filter((s): s is string => !!s);
    const signals = [...new Set([...business, ...d.findings.map((f) => f.signal).filter((s): s is string => !!s)])].slice(0, 16);
    if (!signals.length) return;
    setBriefError("");
    setState("brief");
    try {
      setBrief(await api("smart/brief", { signals, language: lang === "ko" ? "ko" : "en", project: w.id, rev: d.rev }));
    } catch (e) {
      const code = (e as Error).message;
      setBriefError(
        {
          slow: errors(t).slow,
          offline: errors(t).offline,
          unavailable: t("로컬 모델을 찾지 못했습니다. 기본 진단은 그대로 사용할 수 있습니다.", "No local model found. The review remains available."),
          busy: t("다른 해설을 만드는 중입니다. 잠시 후 다시 시도하세요.", "Another brief is in progress."),
          stale: t("작업표가 바뀌었습니다. 다시 진단하세요.", "The table changed. Rerun the review."),
          model: t("모델 응답이 검증 규칙을 통과하지 못해 표시하지 않았습니다.", "The model answer failed validation and was not shown."),
        }[code] ?? t("요약을 만들지 못했습니다.", "Could not write the brief."),
      );
    } finally {
      setState("");
    }
  }
  const html = () =>
    d && ro
      ? executiveReport({ d, r: ro, cols, project: w.name, projectId: w.id, t, lang, brief, polarity, created })
      : "";
  // Import-and-analyze runs the whole pipeline once without further clicks.
  useEffect(() => {
    if (!autorun || d || state) return;
    started?.();
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autorun]);
  useEffect(() => {
    if (!d || !ro || !pipeline || pipeline === "done" || state) return;
    if (autoBrief.current) {
      autoBrief.current = false;
      setPipeline("ai");
      void summarize().finally(() => setPipeline("done"));
    } else setPipeline("done");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, ro, state]);
  function start() {
    autoBrief.current = !!w.localAI;
    setPipeline("stats");
    void diagnose();
  }
  function openReport() {
    setPreviewing(true);
    preview.current?.showModal();
  }
  function print() {
    const doc = html();
    if (!doc) return;
    const frame = document.createElement("iframe");
    frame.className = "printFrame";
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.addEventListener("load", () => {
      const win = frame.contentWindow;
      if (!win) return frame.remove();
      win.addEventListener("afterprint", () => frame.remove(), { once: true });
      win.print();
    }, { once: true });
    frame.srcdoc = doc;
    document.body.appendChild(frame);
  }
  async function exportCSV() {
    setError("");
    try {
      save(await api(`projects/${w.id}/export?fmt=csv&result=0`), file);
    } catch (e) {
      setError(errors(t)[(e as Error).message] ?? errors(t).server);
    }
  }
  function act(code: string, columns: number[]) {
    const target = destination(code);
    if (!target) return;
    if (target.method && columns.length) recommend(columns[0], target.method, columns[1]);
    else go(target.page);
  }

  const briefCard = (
        <div className="wbBrief panel">
          <div className="row between">
            <b><Sparkles />{t("로컬 AI 요약", "Local AI brief")}</b>
            {w.localAI && (
              <button onClick={summarize} disabled={state !== "" || stale}>
                {state === "brief" ? <LoaderCircle className="spin" /> : <Sparkles />}
                {brief ? t("다시 요약", "Rewrite") : t("요약 만들기", "Write brief")}
              </button>
            )}
          </div>
          {brief ? (
            <>
              <p className="meaning">{brief.meaning}</p>
              <p>{brief.next}</p>
              <small className="muted">{t("검증된 관찰 중 하나를 모델이 골랐고 다음 점검은 모델 문장입니다. 수치는 위 진단과 대조하세요.", "The model picked one verified observation; the next step is model text. Compare with the figures.")}</small>
            </>
          ) : (
            <p className="muted">
              {w.localAI
                ? t("이 PC의 모델에 진단 항목 이름만 전달합니다. 셀 값·열 이름·수치는 보내지 않습니다.", "Only finding names go to the local model; no cells, column names or figures.")
                : t("로컬 모델이 없어도 진단과 계획은 그대로 사용할 수 있습니다.", "The review and plan work without a local model.")}
            </p>
          )}
          {briefError && <p className="wbError" role="alert">{briefError}</p>}
        </div>
  );
  const toolbar = (
    <div className="wbToolbar">
      <div className="segmented" role="group" aria-label={t("계산 엔진", "Engine")}>
        {(["R", "Python"] as const).map((e) => (
          <button key={e} type="button" aria-pressed={engine === e} disabled={state !== "" || (e === "R" && !r)} onClick={() => setEngine(e)}>
            {e}
          </button>
        ))}
      </div>
      <button className="primary" onClick={start} disabled={state !== "" || !w.head}>
        {state === "running" ? <LoaderCircle className="spin" /> : <Play />}
        {d ? t("다시 분석", "Run again") : t("분석 시작", "Start analysis")}
      </button>
      {state === "running" && (
        <button onClick={() => void api("cancel/" + job.current, {}).catch(() => {})}>
          <X />
          {t("취소", "Cancel")}
        </button>
      )}
      <div className="spacer" />
      {d && (
        <>
          <button className="primary" onClick={openReport} disabled={state !== ""}>
            <BookOpen />
            {t("보고서 보기", "View report")}
          </button>
        </>
      )}
    </div>
  );

  const steps: [string, string][] = [
    ["data", t("데이터 확인", "Data loaded")],
    ["stats", t("통계 분석", "Statistics")],
    ["ai", t("AI 해석", "AI interpretation")],
    ["done", t("결론·보고서", "Conclusion & report")],
  ];
  const at = pipeline ? steps.findIndex(([k]) => k === pipeline) : -1;
  const stepper = pipeline && (
    <ol className="stepper" aria-label={t("분석 진행", "Progress")}>
      {steps.map(([key, label], i) => {
        const skipped = key === "ai" && !w.localAI;
        const status = pipeline === "done" || i < at ? "done" : i === at ? "now" : "next";
        return (
          <li key={key} className={status + (skipped ? " skipped" : "")} aria-current={status === "now" ? "step" : undefined}>
            <span className="dot">{status === "done" ? <Check /> : status === "now" ? <LoaderCircle className="spin" /> : i + 1}</span>
            <span>{label}{skipped && <small>{t("모델 없음 · 건너뜀", "No model · skipped")}</small>}</span>
          </li>
        );
      })}
    </ol>
  );
  const reportDialog = (
    <dialog ref={preview} className="execDialog" aria-label={t("보고서 미리보기", "Report preview")} onClose={() => setPreviewing(false)}>
      <header>
        <b><BookOpen />{t("데이터 분석 보고서", "Data analysis report")}</b>
        <div className="row">
          <button onClick={() => d && save(new Blob([html()], { type: "text/html;charset=utf-8" }), `report-${w.id}-v${d.rev}.html`)}>
            <FileText />{t("HTML 저장", "Save HTML")}
          </button>
          <button className="primary" onClick={print}><Printer />{t("인쇄 · PDF", "Print · PDF")}</button>
          <button aria-label={t("닫기", "Close")} onClick={() => preview.current?.close()}><X /></button>
        </div>
      </header>
      {previewing && <iframe title={t("보고서 본문", "Report body")} sandbox="allow-same-origin" srcDoc={html()} />}
      <footer className="muted">{t("PDF는 인쇄 창에서 ‘PDF로 저장’을 선택하세요. 담당과 기한 칸은 인쇄 후 기입할 수 있습니다.", "Choose Save as PDF in the print dialog. Owner and due columns can be filled in after printing.")}</footer>
    </dialog>
  );

  if (!d)
    return (
      <div className="workbench">
        {toolbar}
        <section className="wbEmpty panel">
          <div className="wbEmptyIcon"><SquareTerminal /></div>
          <h2>{t("데이터로 결론과 향후 계획 만들기", "Turn data into conclusions and a plan")}</h2>
          <p>
            {t(
              "엑셀이나 CSV를 넣고 실행하면 통계를 몰라도 읽을 수 있는 말로 무엇이 잘되고(강점) 무엇이 뒤처지는지(약점), 키울 기회와 주의할 위험을 알려 주고, 목표 수치가 있는 실행 계획을 만듭니다. 계산은 R 또는 Python이 하고, 전문가용 점검 결과와 재현 스크립트도 함께 볼 수 있습니다.",
              "Run it on your spreadsheet to see, in plain words, what is going well, what lags, which levers to test and which risks to watch, with an action plan and targets. R or Python does the math; expert checks and scripts are one tab away.",
            )}
          </p>
          {stepper || (
            <ul className="wbSteps">
              <li><b>1</b>{t("통계 분석", "Statistics")}</li>
              <li><b>2</b>{t("AI 해석", "AI interpretation")}</li>
              <li><b>3</b>{t("강점·약점과 실행 계획", "Strengths, weaknesses, plan")}</li>
              <li><b>4</b>{t("보고서", "Report")}</li>
            </ul>
          )}
          {state === "running" && <p className="wbRunning" role="status"><LoaderCircle className="spin" />{t(`${engine} 엔진으로 계산하는 중입니다…`, `Computing with ${engine}…`)}</p>}
          {error && <p className="wbError" role="alert">{error}</p>}
        </section>
      </div>
    );

  return (
    <div className="workbench">
      {toolbar}
      {error && <p className="wbError" role="alert">{error}</p>}
      {stale && (
        <p className="wbStale" role="status">
          {t(`이 진단은 v${d.rev} 기준입니다. 작업표가 v${w.head}로 바뀌었으니 다시 진단하세요.`, `This review is for v${d.rev}; the table is now v${w.head}. Run again.`)}
        </p>
      )}

      {stepper}
      {reportDialog}
      <div className="viewTabs" role="tablist" aria-label={t("보기", "View")}>
        {([
          ["conclusion", t("결론과 계획", "Conclusion & plan"), Compass],
          ["check", t("데이터 점검", "Data check"), ListChecks],
          ["bench", t("분석 작업대", "Workbench"), SquareTerminal],
        ] as const).map(([key, label, Icon]) => (
          <button key={key} role="tab" aria-selected={view === key} onClick={() => setView(key)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {view === "conclusion" && ro && (
        <Conclusion r={ro} cols={cols} t={t} polarity={polarity} setPolarity={setPolarity}
          measures={ro.measures} network={d.network ?? []} briefCard={briefCard} onReport={openReport} />
      )}
      {view === "check" && (
      <section className="wbHero">
        <div className="wbScore" style={{ ["--score" as string]: d.health.score }}>
          <div className="ring" role="img" aria-label={t(`자료 준비 점수 ${d.health.score}점`, `Readiness ${d.health.score}`)}>
            <b>{d.health.score}</b>
          </div>
          <div>
            <small>{t("자료 준비 점수", "Data readiness")}</small>
            <strong>{healthLabel(d.health.score, t)}</strong>
            <span className="muted">
              {d.health.deductions.length
                ? d.health.deductions.map((x) => `${ded[x.code] ?? x.code} −${x.points}`).join(" · ")
                : t("감점 없음", "No deductions")}
            </span>
          </div>
        </div>
        <div className="wbCounts">
          {(Object.keys(counts) as Severity[]).map((s) => {
            const Icon = ICON[s];
            return (
              <div key={s} className={"count " + s}>
                <Icon />
                <b>{counts[s]}</b>
                <span>{sev[s]}</span>
              </div>
            );
          })}
        </div>
      </section>
      )}

      {view === "bench" && (
      <div className="wbGrid">
        <section className="pane scriptPane" aria-label={t("재현 스크립트", "Reproduction script")}>
          <header>
            <b><Braces />{t("재현 스크립트", "Script")}</b>
            <div className="tabs" role="tablist">
              {(["R", "Python"] as const).map((k) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{k}</button>
              ))}
            </div>
            <button title={t("복사", "Copy")} aria-label={t("스크립트 복사", "Copy script")} onClick={async () => {
              await navigator.clipboard?.writeText(script).catch(() => undefined);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}>
              <ClipboardCopy />
              {copied ? t("복사됨", "Copied") : ""}
            </button>
            <button title={t("작업표 CSV", "Table CSV")} onClick={exportCSV}><Download />CSV</button>
          </header>
          <pre className="code">
            {script.split("\n").map((line, i) => (
              <span key={i} className={line.startsWith("#") ? "comment" : ""}>
                <i>{i + 1}</i>
                {line || " "}
                {"\n"}
              </span>
            ))}
          </pre>
        </section>

        <section className="pane envPane" aria-label={t("환경", "Environment")}>
          <header><b><Variable />{t("환경 · 열", "Environment")}</b><span className="muted">{t(`${fmt(d.rows)}행 · ${cols.length}열 · v${d.rev}`, `${fmt(d.rows)} rows · ${cols.length} cols · v${d.rev}`)}</span></header>
          <div className="scroll">
            <table className="envTable">
              <thead>
                <tr><th>{t("열", "Column")}</th><th>{t("유형", "Type")}</th><th>{t("유효", "Valid")}</th><th>{t("빈칸", "Blank")}</th><th>{t("평균", "Mean")}</th><th>{t("중앙값", "Median")}</th></tr>
              </thead>
              <tbody>
                {d.environment.map((e) => (
                  <tr key={e.index}>
                    <td title={e.name}><b>{e.name}</b>{e.identifier && <small className="chip">ID</small>}</td>
                    <td>{kinds(t)[e.kind] ?? e.kind}</td>
                    <td className="num">{fmt(e.valid)}</td>
                    <td className={"num " + (e.missing ? "warn" : "")}>{fmt(e.missing)}</td>
                    <td className="num">{fmt(e.mean ?? null)}</td>
                    <td className="num">{fmt(e.median ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="pane consolePane" aria-label={t("콘솔", "Console")}>
          <header><b><SquareTerminal />{t("콘솔 · 계산 기록", "Console")}</b><span className="muted">{t(`${entries.length}개 계산`, `${entries.length} runs`)}</span></header>
          <div className="console" role="log">
            {entries.map((e) => (
              <button key={e.run} className={"entry " + (picked === e.run ? "picked" : "")} onClick={() => pick(e.run)} aria-pressed={picked === e.run}>
                <span className="prompt">&gt; {e.command}</span>
                <span className="source">{e.source}</span>
                {e.lines.map((line, i) => <span key={i} className="out">{line}</span>)}
              </button>
            ))}
            <div ref={consoleEnd} />
          </div>
        </section>

        <section className="pane plotPane" aria-label={t("플롯", "Plots")}>
          <header>
            <b><ChartScatter />{t("플롯", "Plots")}</b>
            <select aria-label={t("그래프 선택", "Choose plot")} value={picked} onChange={(e) => pick(Number(e.target.value))}>
              {entries.map((e) => <option key={e.run} value={e.run}>{e.command.slice(0, 60)}</option>)}
            </select>
          </header>
          <div className="plotBody"><Plot run={d.runs[picked]} cols={cols} t={t} /></div>
        </section>
      </div>
      )}

      {view === "check" && (
      <>
      <section className="panel wbFindings">
        <header className="row between">
          <h2>{t("핵심 진단과 해결점", "Findings and solutions")}</h2>
          <span className="muted">{t("엔진 계산값과 전체 작업표 점검을 규칙으로 판정했습니다.", "Rules over engine results and the full-table profile.")}</span>
        </header>
        <ol>
          {d.findings.map((f, i) => {
            const Icon = ICON[f.severity];
            const target = destination(f.solution);
            return (
              <li key={i} className={"finding " + f.severity}>
                <span className="sev"><Icon />{sev[f.severity]}</span>
                <div className="body">
                  <small>{area[f.area] ?? f.area}</small>
                  <b>{findingTitle(f, cols, t)}</b>
                  <p className="evidence">{findingEvidence(f, t)}</p>
                  <p className="solution"><ArrowRight />{solutionText(f.solution, cols, f, t)}</p>
                </div>
                {target && (
                  <button onClick={() => act(f.solution, f.columns)}>
                    {target.page === "analysis" ? t("분석 열기", "Open analysis") : target.page === "prep" ? t("전처리 열기", "Open prepare") : t("데이터 편집", "Open editor")}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel wbPlan">
        <header className="row between">
          <h2>{t("자료 정리·분석 단계", "Data and analysis steps")}</h2>
          <span className="muted">{t("완료 표시는 이 화면에서만 유지됩니다.", "Checkmarks stay on this screen only.")}</span>
        </header>
        <div className="phases">
          {PHASES.map((p) => {
            const steps = d.plan.map((s, i) => ({ ...s, i })).filter((s) => s.phase === p);
            const finished = steps.filter((s) => done[s.i]).length;
            return (
              <div key={p} className={"phase " + p}>
                <h3>{phases[p][0]}<span>{finished}/{steps.length}</span></h3>
                <p className="muted">{phases[p][1]}</p>
                {steps.length ? (
                  <ul>
                    {steps.map((s) => (
                      <li key={s.i} className={done[s.i] ? "done" : ""}>
                        <label>
                          <input type="checkbox" checked={!!done[s.i]} onChange={(e) => mark({ ...done, [s.i]: e.target.checked })} />
                          <span>{solutionText(s.code, cols, s, t)}</span>
                        </label>
                        <small>{doneText(s.code, t)}</small>
                        {destination(s.code) && (
                          <button className="link" onClick={() => act(s.code, s.columns)}>
                            {t("바로 가기", "Go")}<ArrowRight />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">{t("해당 작업 없음", "Nothing needed")}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
      </>
      )}
    </div>
  );
}
