import type { T } from "./lib";

// Title strings are static translations. Only pass markup rendered by React.
export function reportDocument(
  t: T,
  titleText: string,
  body: string,
  executive: boolean,
) {
  return `<!doctype html><html lang="${t("ko", "en")}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${titleText}</title>
<style>
@page{size:210mm 297mm;margin:12mm}body{max-width:860px;margin:auto;padding:4%;font:14px/1.5 "Segoe UI","Malgun Gothic",sans-serif;color:#182037}
h1{font-size:22px;margin:0}h3{font-size:15px;margin:0 0 5px;color:#3945b0}
article{overflow-wrap:anywhere}section{border-top:1px solid #cbd1e4;padding:8px 0;break-inside:avoid}p,ul{margin:3px 0}ul{padding-left:18px}
small,.meta,.note{font-size:11px;color:#495671}.meta{margin-bottom:8px}
.trafficStats{display:flex;gap:5%;flex-wrap:wrap}.trafficStats strong{display:block;font-size:17px}
.scroll{overflow:visible}table{width:100%;font-size:11px;border-collapse:collapse;font-variant-numeric:tabular-nums}
td,th{text-align:right;padding:4px;border-bottom:1px solid #dce0ee}td:first-child,th:first-child{text-align:left}
.overRate,.warn{color:#914500;font-weight:600}

.investment .trafficStats{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;background:#f3f5ff;border-radius:8px;padding:10px 12px;margin:8px 0}
.investment .bestQuote td{background:#e4f7f1;font-weight:bold;color:#075a4e}
.investment .scroll{overflow:auto}.investment table{white-space:nowrap}.investment td:first-child{white-space:normal}
.operations{overflow-wrap:anywhere}.operations .trafficStats{background:#f3f5ff;border-radius:8px;padding:10px 12px;gap:24px}
.operations h2{font-size:17px;color:#3945b0;margin:16px 0 6px;break-after:avoid}
.operations strong{font-variant-numeric:tabular-nums}
.operations .meta{margin:4px 0 8px}.operations .scroll{overflow:auto}
.itReport .sampleMark{color:#9b570a}.itReport .lead{font-size:16px;font-weight:700;line-height:1.5;margin:10px 0}
.itReport .trafficStats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;background:#f3f5ff;border-radius:8px;padding:10px 12px;margin:10px 0}
.itReport .trafficStats strong{font-size:22px}
.itReport td.good{color:#0a6b52;font-weight:600}.itReport td.bad{color:#a8291f;font-weight:600}
.itReport .todo td,.itReport .todo th{text-align:left;vertical-align:top}.itReport .todo th:nth-child(n+3){width:13%}
.itReport svg{width:100%;height:auto;max-height:62mm}
@media print{
h3{break-after:avoid}tr{break-inside:avoid}
.summary h1{font-size:16pt}.summary .investment{font-size:9pt;line-height:1.35}
.summary .investment .trafficStats{grid-template-columns:repeat(4,minmax(0,1fr));padding:6px 8px}
.summary .investment .trafficStats strong{font-size:11pt}
.summary .investment table{font-size:8pt;white-space:normal}
.investment .scroll,.operations .scroll{overflow:visible}.operations table{table-layout:fixed}.operations th,.operations td{padding:3px}body{padding:0;font-size:10pt}section{padding:6px 0}}
</style></head><body class="${executive ? "summary" : "engineering"}"><h1>${titleText}</h1>${body}</body></html>`;
}
