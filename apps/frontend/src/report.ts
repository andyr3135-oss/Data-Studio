import type { T } from "./lib";
import {
  esc,
  findingEvidence,
  findingTitle,
  healthLabel,
  rScript,
  severityLabel,
  solutionText,
  transcript,
  type Brief,
  type Diagnosis,
  type Run,
} from "./diagnosis.ts";
import {
  KINDS,
  actionText,
  guessPolarity,
  headline,
  horizonLabel,
  itemText,
  kindLabel,
  plain,
  polarityLabel,
  type Polarity,
  type Readout,
} from "./readout.ts";

/*
 * Executive report in the layout common to corporate analysis decks:
 * cover, executive summary, KPI table, charts, SWOT, action roadmap with
 * owner and due-date columns, data reliability and appendices. Every value
 * comes from the review; every user-derived string is escaped.
 */
export type ReportInput = {
  d: Diagnosis;
  r: Readout;
  cols: string[];
  project: string;
  projectId: number;
  t: T;
  lang: string;
  brief: Brief | null;
  polarity: Record<number, Polarity>;
  created: Date;
};

const NAVY = "#12284c";
const TONE = { good: "#0e7a5f", bad: "#b3261e", base: "#5b6b86", accent: "#2f5bd3" };

function stamp(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
const arrow = (change: number | undefined) =>
  change == null ? "—" : `${change > 0 ? "▲" : change < 0 ? "▼" : "■"} ${Math.round(Math.abs(change) * 1000) / 10}%`;

/* Horizontal bars with an optional reference line. Labels are escaped. */
function bars(items: { label: string; value: number; tone: string }[], title: string, ref?: { value: number; label: string }) {
  const w = 640, row = 30, left = 150, right = 70, top = 34;
  const h = top + items.length * row + 26;
  const values = items.map((i) => i.value).concat(ref ? [ref.value] : []);
  const max = Math.max(...values, 0), min = Math.min(...values, 0);
  const span = max - min || 1;
  const x = (v: number) => left + ((v - min) / span) * (w - left - right);
  const bar = items.map((it, i) => {
    const y = top + i * row;
    const x0 = x(Math.min(0, it.value)), x1 = x(Math.max(0, it.value));
    return `<text x="${left - 10}" y="${y + 18}" text-anchor="end" class="l">${esc(it.label.length > 16 ? it.label.slice(0, 15) + "…" : it.label)}</text>` +
      `<rect x="${x0}" y="${y + 5}" width="${Math.max(1.5, x1 - x0)}" height="${row - 12}" rx="3" fill="${it.tone}"/>` +
      `<text x="${x1 + 6}" y="${y + 18}" class="v">${esc(plain(it.value))}</text>`;
  }).join("");
  const line = ref
    ? `<line x1="${x(ref.value)}" x2="${x(ref.value)}" y1="${top - 4}" y2="${h - 22}" stroke="${NAVY}" stroke-dasharray="4 3"/><text x="${x(ref.value)}" y="${h - 8}" text-anchor="middle" class="r">${esc(ref.label)}</text>`
    : "";
  return `<figure class="chart"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">${bar}${line}</svg></figure>`;
}

function charts(input: ReportInput) {
  const { d, r, cols, t } = input;
  const pol = (i: number) => input.polarity[i] ?? guessPolarity(cols[i] ?? "", d.network?.includes(i) ?? false);
  const out: string[] = [];
  const anovas = d.runs.filter((run) => run.method === "anova" && (run.metrics?.p ?? 1) < 0.05 && r.measures.includes(run.columns?.[0] ?? -1));
  for (const run of anovas.slice(0, 2)) {
    const [x, g] = run.columns ?? [];
    const counts = new Map((run.counts ?? []).map(([k, n]) => [String(k), Number(n)]));
    const groups = (run.points ?? []).map(([k, m]) => ({ name: String(k), mean: Number(m), n: counts.get(String(k)) ?? 0 }));
    const total = groups.reduce((s, i) => s + i.n, 0) || 1;
    const overall = groups.reduce((s, i) => s + i.mean * i.n, 0) / total;
    const sorted = [...groups].sort((a, b) => b.mean - a.mean);
    const best = pol(x) === "down" ? sorted[sorted.length - 1] : sorted[0];
    const worst = pol(x) === "down" ? sorted[0] : sorted[sorted.length - 1];
    out.push(bars(
      sorted.map((i) => ({ label: i.name, value: i.mean, tone: pol(x) === "none" ? TONE.accent : i === best ? TONE.good : i === worst ? TONE.bad : TONE.base })),
      t(`${cols[g]}별 ${cols[x]} 평균`, `${cols[x]} mean by ${cols[g]}`),
      { value: overall, label: t(`전체 평균 ${plain(overall)}`, `Overall ${plain(overall)}`) },
    ));
  }
  const trends = d.runs.filter((run): run is Run & { early: NonNullable<Run["early"]>; late: NonNullable<Run["late"]> } =>
    run.method === "trend" && !!run.early && !!run.late && r.measures.includes(run.columns?.[0] ?? -1));
  if (trends.length) {
    const items = trends.slice(0, 4).map((run) => {
      const x = run.columns![0];
      const good = pol(x) === "none" ? null : ((run.change ?? 0) > 0) === (pol(x) === "up");
      return { label: cols[x] ?? "", value: (run.change ?? 0) * 100, tone: good == null ? TONE.accent : good ? TONE.good : TONE.bad };
    });
    out.push(bars(items, t("앞 기간 대비 뒤 기간 평균 변화율(%)", "Change of later vs earlier mean (%)"), { value: 0, label: "0%" }));
  }
  return out.join("");
}

export function executiveReport(input: ReportInput) {
  const { d, r, cols, project, projectId, t, lang, brief, created } = input;
  const kinds = kindLabel(t), horizons = horizonLabel(t), pols = polarityLabel(t), sev = severityLabel(t);
  const pol = (i: number) => input.polarity[i] ?? guessPolarity(cols[i] ?? "", d.network?.includes(i) ?? false);
  const trendRuns = d.runs.filter((x) => x.method === "trend" && x.early && x.late);
  const period = trendRuns.length
    ? `${trendRuns[0].early!.start} ~ ${trendRuns[0].late!.end}`
    : t("날짜 열 없음", "No date column");
  const docId = `DS-${projectId}-V${d.rev}-${created.toISOString().slice(0, 10).replaceAll("-", "")}`;
  const count = (k: string) => r.items.filter((i) => i.kind === k).length;
  const top = r.items.filter((i) => i.kind !== "note").slice(0, 4);
  // One message per kind first, so the summary is balanced, then fill with the next strongest.
  const firsts = KINDS.map((k) => r.items.find((i) => i.kind === k)).filter((i): i is NonNullable<typeof i> => !!i);
  const takeaways = [...firsts, ...top.filter((i) => !firsts.includes(i))].slice(0, 4);
  const tag = (k: string) => `<span class="tag ${k}">${esc(kinds[k as keyof typeof kinds][0])}</span>`;

  const kpiRows = r.measures.map((i) => {
    const s = d.runs.find((x) => x.method === "summary" && x.columns?.[0] === i);
    const tr = trendRuns.find((x) => x.columns?.[0] === i);
    const m = s?.metrics ?? {};
    const change = tr?.change;
    const good = change == null || pol(i) === "none" ? "" : (change > 0) === (pol(i) === "up") ? "good" : "bad";
    return `<tr><th>${esc(cols[i])}</th><td>${esc(pols[pol(i)])}</td><td class="n">${esc(plain(m.mean))}</td><td class="n">${esc(plain(m.median))}</td><td class="n">${esc(plain(m.min))} ~ ${esc(plain(m.max))}</td><td class="n">${esc(plain(s?.n))}</td><td class="n ${good}">${esc(arrow(change))}</td></tr>`;
  }).join("");

  const swot = KINDS.map((k) => {
    const list = r.items.filter((i) => i.kind === k);
    return `<section class="quad ${k}"><h3>${esc(kinds[k][0])}<small>${esc(kinds[k][1])}</small></h3>${
      list.length
        ? `<ul>${list.map((i) => { const x = itemText(i, cols, t); return `<li><b>${esc(x.title)}</b><span>${esc(x.body)}</span></li>`; }).join("")}</ul>`
        : `<p class="none">${esc(t("이 자료에서는 뚜렷하게 보이지 않습니다.", "Nothing clear in this data."))}</p>`
    }</section>`;
  }).join("");

  let no = 0;
  const roadmap = r.actions.map((a) => {
    const x = actionText(a, cols, t);
    no += 1;
    return `<tr><td class="c">${no}</td><td><span class="when ${a.horizon}">${esc(horizons[a.horizon][0])}</span></td><td><b>${esc(x.task)}</b></td><td>${esc(x.target)}</td><td>${esc(x.check)}</td><td class="fill"></td><td class="fill"></td></tr>`;
  }).join("");

  const quality = d.findings.filter((f) => f.area === "quality" || f.area === "distribution").map((f) =>
    `<tr><td><span class="sev ${f.severity}">${esc(sev[f.severity])}</span></td><td><b>${esc(findingTitle(f, cols, t))}</b><br><small>${esc(findingEvidence(f, t))}</small></td><td>${esc(solutionText(f.solution, cols, f, t))}</td></tr>`,
  ).join("");

  const ai = brief
    ? `<div class="ai"><b>${esc(t("AI 해석", "AI interpretation"))}</b><p>${esc(brief.meaning)} ${esc(brief.next)}</p><small>${esc(t("이 PC의 로컬 모델이 검증된 관찰을 바탕으로 쓴 문장입니다. 수치는 포함하지 않으며 본문 수치가 우선합니다.", "Written by the on-device model from verified observations. It has no figures; the figures in this report take precedence."))}</small></div>`
    : "";

  const log = transcript(d, cols, t).map((e) => `&gt; ${esc(e.command)}   # ${esc(e.source)}\n${e.lines.map(esc).join("\n")}`).join("\n\n");
  const glossary: [string, string][] = [
    [t("전체 평균", "Overall mean"), t("모든 행의 평균입니다. 항목별 비교의 기준선으로 씁니다.", "Mean over all rows; the baseline for comparisons.")],
    [t("우연으로 보기 어려움", "Unlikely to be chance"), t("일원분산분석의 유의확률이 0.05 미만이라는 뜻입니다.", "One-way ANOVA p-value below 0.05.")],
    [t("함께 움직임", "Moves together"), t("피어슨 상관계수 절댓값 0.7 이상입니다. 원인 관계를 뜻하지 않습니다.", "|Pearson r| ≥ 0.7. Not a causal claim.")],
    [t("앞·뒤 기간", "Earlier and later period"), t("관찰한 날짜를 절반으로 나눈 두 구간입니다. 10% 이상 변하면 강점 또는 약점으로 봅니다.", "Observed dates split in half; a change of 10% or more is classified.")],
    [t("흔들림", "Swing"), t("표준편차를 평균으로 나눈 값(변동계수)입니다. 50% 이상이면 위험으로 봅니다.", "Standard deviation over mean; 50% or more is a risk.")],
    [t("자료 준비 점수", "Data readiness"), t("형식 오류·빈칸·중복·이상값에 따라 감점하는 규칙 기반 점수입니다.", "Rule-based score with deductions for errors, blanks, duplicates and outliers.")],
  ];

  return `<!doctype html><html lang="${lang === "ko" ? "ko" : "en"}"><head><meta charset="utf-8">
<title>${esc(project)} · ${esc(t("데이터 분석 보고서", "Data analysis report"))}</title>
<style>
@page{size:A4;margin:16mm 15mm 18mm;@bottom-left{content:"Data Studio";font:8pt sans-serif;color:#8a94a6}@bottom-right{content:counter(page) " / " counter(pages);font:8pt sans-serif;color:#8a94a6}}
*{box-sizing:border-box}
body{margin:0;background:#e9edf3;color:#1d2433;font:10.5pt/1.62 "Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Segoe UI",sans-serif;letter-spacing:-.01em;word-break:keep-all;overflow-wrap:anywhere}
.doc{max-width:210mm;margin:24px auto;background:#fff;box-shadow:0 8px 40px rgb(18 40 76/18%)}
.cover{background:${NAVY};color:#fff;padding:34px 40px 30px;position:relative}
.cover .brand{display:flex;justify-content:space-between;font-size:9pt;letter-spacing:.12em;text-transform:uppercase;color:#a9b8d6}
.cover .brand b{color:#fff;letter-spacing:.04em;text-transform:none;font-size:10.5pt}
.cover h1{font-size:23pt;line-height:1.28;margin:26px 0 6px;letter-spacing:-.03em}
.cover .sub{color:#c9d4ea;font-size:11pt;margin:0}
.cover dl{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 24px;margin:26px 0 0;padding-top:16px;border-top:1px solid rgb(255 255 255/18%)}
.cover dt{font-size:8pt;color:#93a5c8;letter-spacing:.06em}.cover dd{margin:0;font-weight:600;font-size:10pt}
.cover .class{margin-left:10px;border:1px solid #93a5c8;color:#dbe3f3;font-size:8pt;font-style:normal;padding:1px 7px;border-radius:3px;letter-spacing:.02em}
main{padding:10px 40px 34px}
h2{font-size:14pt;color:${NAVY};margin:30px 0 12px;padding-bottom:7px;border-bottom:2px solid ${NAVY};break-after:avoid;page-break-after:avoid}
h2 .no{margin-right:10px;font-size:10pt;color:${TONE.accent};font-weight:800;letter-spacing:.04em}
h3{font-size:11pt;margin:0 0 6px;color:${NAVY}}
p{margin:6px 0}small{color:#5f6b80}
.lead{font-size:13.5pt;font-weight:700;line-height:1.5;color:${NAVY};background:#f2f5fb;border-left:5px solid ${TONE.accent};padding:14px 18px;margin:14px 0}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
.kpi{border:1px solid #dfe5ee;border-radius:6px;padding:10px 14px}
.kpi small{display:block;font-size:8.5pt}.kpi b{font-size:19pt;color:${NAVY};letter-spacing:-.03em}.kpi.good b{color:${TONE.good}}.kpi.bad b{color:${TONE.bad}}
.take{margin:10px 0 0;padding:0;list-style:none;counter-reset:k}
.take li{counter-increment:k;display:grid;grid-template-columns:28px 1fr;gap:10px;padding:9px 0;border-bottom:1px solid #edf0f5}
.take li::before{content:counter(k);display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:${NAVY};color:#fff;font-size:9pt;font-weight:700}
.take span{display:block;color:#5f6b80;font-size:9.5pt}
.tag{display:inline-block;font-size:8pt;font-weight:700;padding:1px 7px;border-radius:3px;margin-right:6px;vertical-align:1px}
.tag.strength{background:#e3f4ee;color:${TONE.good}}.tag.weakness{background:#fbe9e7;color:${TONE.bad}}.tag.opportunity{background:#e8eefc;color:${TONE.accent}}.tag.risk{background:#fdf1dc;color:#8a5a00}
.ai{border:1px solid #d6e0f5;background:#f7f9fe;border-radius:6px;padding:10px 14px;margin:12px 0}.ai b{color:${TONE.accent};font-size:9pt;letter-spacing:.04em}.ai p{margin:3px 0}
table{width:100%;border-collapse:collapse;font-size:9.5pt;margin:8px 0}
th,td{padding:7px 9px;border-bottom:1px solid #e4e8ef;text-align:left;vertical-align:top}
thead th{white-space:nowrap;background:${NAVY};color:#fff;font-weight:600;font-size:9pt;border:0}
tbody tr:nth-child(even) td,tbody tr:nth-child(even) th{background:#f7f9fc}
tbody th{font-weight:700}
td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}td.c{text-align:center;color:#5f6b80}
td.good{color:${TONE.good};font-weight:700}td.bad{color:${TONE.bad};font-weight:700}
td.fill{min-width:62px;border-bottom:1px solid #c9d1de}
.charts{display:grid;grid-template-columns:1fr;gap:12px;margin-top:12px}
.chart{margin:0;border:1px solid #e4e8ef;border-radius:6px;padding:10px 12px;break-inside:avoid}
.chart figcaption{font-weight:700;font-size:9.5pt;color:${NAVY}}
.chart svg{width:100%;height:auto;max-height:70mm}.chart .l{font-size:12px;fill:#36425a}.chart .v{font-size:11.5px;fill:#36425a;font-weight:700}.chart .r{font-size:11px;fill:${NAVY}}
.swot{break-inside:avoid;display:grid;grid-template-columns:1fr 1fr;border:1px solid #dfe5ee;border-radius:6px;overflow:hidden}
.quad{padding:12px 16px;border-right:1px solid #dfe5ee;border-bottom:1px solid #dfe5ee;break-inside:avoid}
.quad:nth-child(2n){border-right:0}.quad:nth-child(n+3){border-bottom:0}
.quad h3{display:flex;justify-content:space-between;gap:8px;padding-bottom:6px;border-bottom:2px solid}.quad h3 small{font-weight:400;font-size:8.5pt}
.quad.strength h3{color:${TONE.good}}.quad.weakness h3{color:${TONE.bad}}.quad.opportunity h3{color:${TONE.accent}}.quad.risk h3{color:#8a5a00}
.quad ul{margin:6px 0 0;padding-left:16px}.quad li{margin:6px 0}.quad li span{display:block;color:#5f6b80;font-size:9pt}.quad .none{color:#8a94a6;font-size:9.5pt}
.when{font-size:8.5pt;font-weight:700;padding:1px 7px;border-radius:3px;white-space:nowrap}
.when.week{background:#fbe9e7;color:${TONE.bad}}.when.month{background:#fdf1dc;color:#8a5a00}.when.quarter{background:#e8eefc;color:${TONE.accent}}.when.routine{background:#e3f4ee;color:${TONE.good}}
.sev{font-size:8.5pt;font-weight:700;white-space:nowrap}.sev.critical{color:${TONE.bad}}.sev.warning{color:#8a5a00}.sev.info{color:${TONE.accent}}.sev.good{color:${TONE.good}}
.score{display:flex;gap:18px;align-items:center;border:1px solid #dfe5ee;border-radius:6px;padding:12px 16px}.score b{font-size:26pt;color:${NAVY}}
.appendix{break-before:page}
pre{background:#f4f6fa;border:1px solid #e4e8ef;border-radius:6px;padding:12px;font:8.5pt/1.5 Consolas,"D2Coding","DejaVu Sans Mono",monospace;white-space:pre-wrap;word-break:break-all}
dl.terms{display:grid;grid-template-columns:150px 1fr;gap:6px 14px;font-size:9.5pt}dl.terms dt{font-weight:700;color:${NAVY}}dl.terms dd{margin:0}
.disclaimer{margin-top:24px;padding-top:10px;border-top:1px solid #e4e8ef;font-size:8.5pt;color:#6b7588}
section,.lead,.kpis,table{break-inside:auto}tr{break-inside:avoid}
@media print{body{background:#fff}.doc{margin:0;box-shadow:none;max-width:none}.cover{-webkit-print-color-adjust:exact;print-color-adjust:exact}thead th,.tag,.when,.take li::before,tbody tr:nth-child(even) td,tbody tr:nth-child(even) th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@media (max-width:720px){.cover dl,.kpis,.charts,.swot{grid-template-columns:1fr 1fr}main,.cover{padding-left:20px;padding-right:20px}}
</style></head><body><div class="doc">
<header class="cover">
  <div class="brand"><b>Data Studio</b><span>${esc(t("데이터 분석 보고서", "Data Analysis Report"))}<i class="class">${esc(t("내부 검토용", "Internal review"))}</i></span></div>
  <h1>${esc(project)}</h1>
  <p class="sub">${esc(t("데이터 기반 현황 진단과 실행 계획", "Data-driven assessment and action plan"))}</p>
  <dl>
    <div><dt>${esc(t("작성일", "Prepared"))}</dt><dd>${esc(stamp(created))}</dd></div>
    <div><dt>${esc(t("분석 대상", "Scope"))}</dt><dd>${esc(t(`${plain(d.rows)}행 · ${cols.length}개 열`, `${plain(d.rows)} rows · ${cols.length} columns`))}</dd></div>
    <div><dt>${esc(t("관측 기간", "Period"))}</dt><dd>${esc(period)}</dd></div>
    <div><dt>${esc(t("계산 엔진", "Engine"))}</dt><dd>${esc(d.engine)}</dd></div>
    <div><dt>${esc(t("자료 버전", "Data version"))}</dt><dd>v${d.rev}</dd></div>
    <div><dt>${esc(t("문서 번호", "Document"))}</dt><dd>${esc(docId)}</dd></div>
  </dl>
</header>
<main>
<h2><span class="no">01</span>${esc(t("핵심 요약", "Executive summary"))}</h2>
<p class="lead">${esc(headline(r, cols, t))}</p>
<div class="kpis">
  <div class="kpi"><small>${esc(t("자료 준비 점수", "Data readiness"))}</small><b>${d.health.score}</b><small>${esc(healthLabel(d.health.score, t))}</small></div>
  <div class="kpi good"><small>${esc(t("강점", "Strengths"))}</small><b>${count("strength")}</b><small>${esc(t("유지·확대할 것", "Keep and grow"))}</small></div>
  <div class="kpi bad"><small>${esc(t("약점·위험", "Weaknesses & risks"))}</small><b>${count("weakness") + count("risk")}</b><small>${esc(t("개선·관리할 것", "Fix and manage"))}</small></div>
  <div class="kpi"><small>${esc(t("실행 과제", "Actions"))}</small><b>${r.actions.length}</b><small>${esc(t("이번 주 ~ 정기 점검", "This week to routine"))}</small></div>
</div>
${ai}
<h3>${esc(t("핵심 메시지", "Key messages"))}</h3>
<ol class="take">${takeaways.map((i) => { const x = itemText(i, cols, t); return `<li><div>${tag(i.kind)}<b>${esc(x.title)}</b><span>${esc(x.body)}</span></div></li>`; }).join("") || `<li><div>${esc(t("뚜렷한 강점이나 약점이 없습니다.", "No clear strengths or weaknesses."))}</div></li>`}</ol>

<h2><span class="no">02</span>${esc(t("주요 지표", "Key metrics"))}</h2>
<table><thead><tr><th>${esc(t("지표", "Measure"))}</th><th>${esc(t("판단 기준", "Direction"))}</th><th>${esc(t("평균", "Mean"))}</th><th>${esc(t("중앙값", "Median"))}</th><th>${esc(t("범위", "Range"))}</th><th>${esc(t("건수", "N"))}</th><th>${esc(t("기간 변화", "Change"))}</th></tr></thead><tbody>${kpiRows || `<tr><td colspan="7">${esc(t("분석할 숫자 열이 없습니다.", "No numeric measures."))}</td></tr>`}</tbody></table>
<small>${esc(t("기간 변화는 관찰한 날짜를 절반으로 나눠 뒤 기간 평균이 앞 기간 평균보다 얼마나 달라졌는지입니다. 초록은 좋아짐, 빨강은 나빠짐입니다.", "Change compares the later half of observed dates with the earlier half. Green is better, red is worse."))}</small>
<div class="charts">${charts(input)}</div>

<h2><span class="no">03</span>${esc(t("강점·약점·기회·위험 분석", "SWOT analysis"))}</h2>
<div class="swot">${swot}</div>

<h2><span class="no">04</span>${esc(t("실행 로드맵", "Action roadmap"))}</h2>
<table class="roadmap"><colgroup><col style="width:6%"><col style="width:10%"><col style="width:30%"><col style="width:24%"><col style="width:14%"><col style="width:8%"><col style="width:8%"></colgroup><thead><tr><th>No.</th><th>${esc(t("시점", "When"))}</th><th>${esc(t("실행 과제", "Action"))}</th><th>${esc(t("목표(KPI)", "Target (KPI)"))}</th><th>${esc(t("확인 방법", "How to check"))}</th><th>${esc(t("담당", "Owner"))}</th><th>${esc(t("기한", "Due"))}</th></tr></thead><tbody>${roadmap}</tbody></table>
<small>${esc(t("목표는 현재 자료에서 계산한 제안값입니다. 담당과 기한은 회의에서 정해 기입하세요.", "Targets are computed suggestions. Fill in owner and due date in review."))}</small>

<h2><span class="no">05</span>${esc(t("데이터 신뢰도", "Data reliability"))}</h2>
<div class="score"><b>${d.health.score}</b><div><strong>${esc(healthLabel(d.health.score, t))}</strong><br><small>${esc(d.health.deductions.length ? t("감점 요인을 정리하면 결론의 신뢰도가 높아집니다.", "Clearing the deductions makes the conclusions more reliable.") : t("감점 요인이 없습니다.", "No deductions."))}</small></div></div>
${quality ? `<table><thead><tr><th>${esc(t("수준", "Level"))}</th><th>${esc(t("점검 결과", "Check"))}</th><th>${esc(t("조치", "Fix"))}</th></tr></thead><tbody>${quality}</tbody></table>` : ""}

<p class="disclaimer">${esc(t("이 보고서는 입력한 자료만으로 계산한 결과입니다. ‘함께 움직임’은 원인 관계를 뜻하지 않으며, 강점·약점 판정은 설정한 판단 기준과 일반적인 기준값(변화 10%, 집중도 50%, 유의수준 0.05)에 따릅니다. 중요한 결정 전에는 원자료와 현장 상황을 함께 확인하세요.", "Computed only from the supplied data. Moving together is not cause; classifications follow the chosen directions and generic thresholds (10% change, 50% share, 0.05 significance). Verify with source data before major decisions."))} · ${esc(docId)}</p>
<section class="appendix">
<h2><span class="no">A</span>${esc(t("분석 방법과 용어", "Method and glossary"))}</h2>
<p>${esc(t(`모든 통계량은 승인된 ${d.engine} 엔진이 이 파일의 v${d.rev} 작업표로 계산했습니다. 판단 기준은 다음과 같습니다: ${input.r.measures.map((i) => `${cols[i]}=${pols[pol(i)]}`).join(", ") || "없음"}.`, `All statistics were computed by the approved ${d.engine} engine on revision v${d.rev}. Directions: ${input.r.measures.map((i) => `${cols[i]}=${pols[pol(i)]}`).join(", ") || "none"}.`))}</p>
<dl class="terms">${glossary.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
<h2><span class="no">B</span>${esc(t("계산 기록", "Computation log"))}</h2><pre>${log}</pre>
<h2><span class="no">C</span>${esc(t("R 재현 스크립트", "R reproduction script"))}</h2><pre>${esc(rScript(d, cols, "data.csv", t))}</pre>
</section>

</main></div></body></html>`;
}
