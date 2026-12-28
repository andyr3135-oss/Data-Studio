import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { api, errors, type T, type Workspace } from "./lib";
import { ReportPreview } from "./ReportPreview";
import {
  actionText,
  change,
  dayText,
  headline,
  monthText,
  nameText,
  pct,
  type Monthly,
  type Period,
} from "./monthlyOps.ts";

/* Received and solved side by side for six months. */
function Trend({ r, t }: { r: Monthly; t: T }) {
  const w = 640, h = 190, base = 150, step = w / r.trend.length;
  const max = Math.max(1, ...r.trend.flatMap((m) => [m.received, m.solved]));
  const y = (n: number) => (n / max) * 118;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t("월별 접수와 해결", "Received and solved by month")}>
      <line x1="0" x2={w} y1={base} y2={base} stroke="#cbd1e4" />
      {r.trend.map((m, i) => (
        <g key={m.month}>
          {([["received", m.received, "#9fb0dc"], ["solved", m.solved, "#3945b0"]] as const).map(([k, n, fill], j) => (
            <g key={k}>
              <rect x={i * step + step / 2 - 30 + j * 32} y={base - y(n)} width="28" height={y(n)} rx="2" fill={fill} />
              <text x={i * step + step / 2 - 16 + j * 32} y={base - y(n) - 6} textAnchor="middle" fontSize="12" fill="#36425a">{n}</text>
            </g>
          ))}
          <text x={i * step + step / 2} y={base + 18} textAnchor="middle" fontSize="12" fill="#36425a">{monthText(m.month, t, true)}</text>
        </g>
      ))}
      <rect x={w / 2 - 88} y={h - 13} width="10" height="10" fill="#9fb0dc" /><text x={w / 2 - 73} y={h - 4} fontSize="12" fill="#36425a">{t("접수", "Received")}</text>
      <rect x={w / 2 + 12} y={h - 13} width="10" height="10" fill="#3945b0" /><text x={w / 2 + 27} y={h - 4} fontSize="12" fill="#36425a">{t("해결", "Solved")}</text>
    </svg>
  );
}

function Groups({ title, rows, t }: { title: string; rows: Monthly["categories"]; t: T }) {
  return (
    <div className="scroll" tabIndex={0} role="region" aria-label={title}>
      <table>
        <thead><tr><th>{title}</th><th>{t("접수", "Received")}</th><th>{t("비교 기간", "Before")}</th><th>{t("해결", "Solved")}</th><th>{t("남음", "Open")}</th><th>{t("목표 시간 준수", "On time")}</th><th>{t("처리 시간", "Hours")}</th></tr></thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.name}><td>{nameText(g.name, t)}</td><td>{g.received}</td><td>{g.before}</td><td>{g.solved}</td><td>{g.left}</td><td>{pct(g.ontime)}</td><td>{g.hours ?? "–"}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MonthlyBody({ r, t }: { r: Monthly; t: T }) {
  const [from, to, was, until] = r.days;
  const line = (label: string, key: keyof Period, show: (v: number | null) => string, kind: "count" | "rate" | "plain", good: 1 | -1 | 0) => {
    const now = r.current[key], before = r.previous[key], c = change(now, before, kind, good);
    return <tr key={key}><td>{label}</td><td>{show(now)}</td><td>{show(before)}</td><td className={c.tone}>{c.text}</td></tr>;
  };
  const n = (v: number | null) => (v == null ? "–" : String(v));
  return (
    <article className="itReport">
      <p className="meta">
        {r.example && <b className="sampleMark">{t("예시 데이터 · ", "Example data · ")}</b>}
        {dayText(from, t)} ~ {dayText(to, t)}{r.partial && t(" (진행 중)", " (in progress)")} · {t("비교", "Compared with")} {dayText(was, t)} ~ {dayText(until, t)} · {t("출처 PIOC", "Source PIOC")} {r.asof} · v{r.version}
      </p>
      <p className="lead">{headline(r, t)}</p>
      <div className="trafficStats">
        <span><small>{t("접수", "Received")}</small><strong>{r.current.received}</strong></span>
        <span><small>{t("해결", "Solved")}</small><strong>{r.current.solved}</strong></span>
        <span><small>{t("남은 요청", "Still open")}</small><strong>{r.current.left}</strong></span>
        <span><small>{t("목표 시간 준수율", "Solved on time")}</small><strong>{pct(r.current.ontime)}</strong></span>
      </div>
      <section>
        <h3>{t("다음에 할 일", "What to do next")}</h3>
        {r.actions.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label={t("다음에 할 일", "What to do next")}>
            <table className="todo">
              <thead><tr><th>{t("할 일", "Task")}</th><th>{t("근거", "Evidence")}</th><th>{t("담당", "Owner")}</th><th>{t("기한", "Due")}</th></tr></thead>
              <tbody>{r.actions.map((a, i) => { const [task, why] = actionText(a, r, t); return <tr key={i}><td>{task}</td><td>{why}</td><td /><td /></tr>; })}</tbody>
            </table>
          </div>
        ) : <p>{t("기준에 걸린 항목이 없습니다.", "Nothing crossed the thresholds.")}</p>}
      </section>
      <section>
        <h3>{t("지난 기간과 비교", "Compared with before")}</h3>
        <div className="scroll">
          <table>
            <thead><tr><th>{t("항목", "Measure")}</th><th>{t("이번", "Now")}</th><th>{t("비교 기간", "Before")}</th><th>{t("변화", "Change")}</th></tr></thead>
            <tbody>
              {line(t("접수", "Received"), "received", n, "count", 0)}
              {line(t("해결", "Solved"), "solved", n, "count", 0)}
              {line(t("기간 끝에 남은 요청", "Open at the end"), "left", n, "count", -1)}
              {line(t("목표 시간 준수율", "Solved on time"), "ontime", pct, "rate", 1)}
              {line(t("처리 시간 중앙값(시간)", "Median hours to solve"), "hours", n, "plain", -1)}
              {line(t(`만족도(5점, 응답 ${r.current.rated}건)`, `Rating out of 5 (${r.current.rated} answers)`), "rating", n, "plain", 1)}
              {line(t("다시 열렸던 요청", "Reopened"), "reopened", n, "count", -1)}
              {line(t("PLAC가 찾은 서버 장애", "Server failures found by PLAC"), "auto", n, "count", -1)}
              {line(t("PTAC로 접속해 해결", "Solved over PTAC"), "visited", n, "count", 0)}
            </tbody>
          </table>
        </div>
      </section>
      <section><h3>{t("최근 6개월", "Last six months")}</h3><div className="scroll" tabIndex={0} role="region" aria-label={t("최근 6개월", "Last six months")}><Trend r={r} t={t} /></div></section>
      <section><h3>{t("분야별", "By category")}</h3><Groups title={t("분야", "Category")} rows={r.categories} t={t} /></section>
      <section><h3>{t("우선순위별", "By priority")}</h3><Groups title={t("우선순위", "Priority")} rows={r.priorities} t={t} /></section>
      <section className="note">
        <h3>{t("계산 기준", "How it is counted")}</h3>
        <ul>
          <li>{t("접수는 들어온 날, 해결은 해결한 날로 셉니다. 날짜는 한국 시간입니다.", "Received by arrival date, solved by the date it was solved, in Korean time.")}</li>
          {r.partial && <li>{t("아직 끝나지 않은 달이라 지난달의 같은 날짜까지와 비교했습니다.", "This month is not over, so it is compared with the same days of last month.")}</li>}
          <li>{t("답이 없어 종료된 요청은 해결에 넣지 않습니다. 준수율은 해결한 요청만 봅니다.", "Tickets closed without an answer do not count as solved. The on-time rate covers solved tickets only.")}</li>
          <li>{t(`처리 시간은 P1은 24시간, 나머지는 업무 시간만 셉니다. 해결이 ${r.min}건보다 적은 비율은 할 일의 근거로 쓰지 않습니다.`, `Hours run around the clock for P1 and in office hours otherwise. Rates from fewer than ${r.min} tickets never drive a task.`)}</li>
          <li>{t("사람 이름과 요청 내용은 PIOC에서 받지 않습니다.", "Names and ticket texts are never received from PIOC.")}</li>
        </ul>
      </section>
    </article>
  );
}

export function MonthlyOps({ w, t }: { w: Workspace; t: T }) {
  const [r, set] = useState<Monthly | null>(null);
  const [bad, fail] = useState("");
  const [preview, show] = useState(false);
  useEffect(() => {
    let here = true;
    api(`projects/${w.id}/monthly`).then((d) => here && set(d)).catch((e) => here && fail((e as Error).message));
    return () => { here = false; };
  }, [w.id, w.head]);
  if (bad) return <p className="panel pad warn" role="alert">{errors(t)[bad] ?? errors(t).server}</p>;
  if (!r) return <div className="panel pad"><div className="skeleton" /></div>;
  const title = t(`${monthText(r.month, t)} IT 지원 월간 보고서`, `IT support report · ${monthText(r.month, t)}`);
  return (
    <section className="panel pad monthlyPage">
      <div className="row between wrap">
        <h2>{title}</h2>
        <button className="primary" aria-haspopup="dialog" onClick={() => show(true)}><FileText />{t("인쇄 · 저장", "Print · Save")}</button>
      </div>
      {r.edited && <p className="warn">{t("작업표를 고쳤지만 보고서는 PIOC에서 받은 원본으로 계산합니다.", "The table was edited; the report still uses the data received from PIOC.")}</p>}
      <MonthlyBody r={r} t={t} />
      {preview && (
        <ReportPreview t={t} close={() => show(false)} title={title} filename={`it-support-${r.month}.html`}
          hint={t("담당과 기한은 인쇄한 뒤 적도록 비워 두었습니다.", "Owner and due date are left blank to fill in.")}>
          <MonthlyBody r={r} t={t} />
        </ReportPreview>
      )}
    </section>
  );
}

type Link = { linked: boolean; port: number; online: boolean; error: string };

/** The key made in PIOC goes in here; it is never shown again. */
export function PiocLink({ t }: { t: T }) {
  const [v, set] = useState<Link | null>(null);
  const [port, setPort] = useState("");
  const [key, setKey] = useState("");
  const [bad, fail] = useState("");
  const [busy, wait] = useState(false);
  const say = (code: string) => errors(t)[code] ?? errors(t).server;
  const run = async (job: () => Promise<Link>) => {
    wait(true);
    fail("");
    try {
      set(await job());
      setKey("");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  };
  useEffect(() => { void run(() => api("pioc")); }, []);
  if (!v) return bad ? <p className="warn" role="alert">{say(bad)}</p> : <div className="skeleton" />;
  const trouble = bad || v.error;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => api("pioc", { port: Number(port || v.port), key })); }}>
      <p role="status"><b>{!v.linked ? t("연결 안 됨", "Not connected") : v.online ? t("연결됨", "Connected") : t("PIOC 응답 없음", "PIOC does not answer")}</b></p>
      {trouble && <p className="warn" role="alert">{say(trouble)}</p>}
      <label>{t("PIOC 포트", "PIOC port")}<input inputMode="numeric" pattern="[0-9]{4,5}" required value={port || String(v.port)} onChange={(e) => setPort(e.target.value)} /></label>
      <label>{t("연결 키", "Link key")}<input type="password" autoComplete="off" required value={key} onChange={(e) => setKey(e.target.value)} placeholder={t("PIOC 설정 → 연결 → PDAS에서 만든 키", "Made in PIOC: Settings → Links → PDAS")} /></label>
      <div className="row wrap">
        <button className="primary" disabled={busy || !key.trim()}>{v.linked ? t("다시 연결", "Reconnect") : t("연결", "Connect")}</button>
        {v.linked && <button type="button" disabled={busy} onClick={() => void run(() => api("pioc", undefined, "DELETE"))}>{t("연결 해제", "Disconnect")}</button>}
      </div>
    </form>
  );
}
