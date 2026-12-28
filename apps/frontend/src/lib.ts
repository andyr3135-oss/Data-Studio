export type T = (ko: string, en: string) => string;
export type Project = {
  id: number;
  name: string;
  description: string;
  head: number;
  updated: string;
  analyses: number;
  analyzed: string | null;
};
export type Column = {
  name: string;
  kind: string;
  unique: number;
  bad: number;
  outliers: number;
  missing: number;
  mean: number | null;
  distribution?: {
    min: number;
    median: number;
    max: number;
    p95: number;
    levels?: {
      lower: { count: number; mean: number; max: number };
      upper: { count: number; mean: number; min: number };
    } | null;
  } | null;
};
export type Quality = {
  hours?: { days: number; rx?: number[]; tx?: number[] } | null;
  columns: Column[];
  count: number;
  missing: number;
  duplicates: number;
};
export type Settings = {
  encoding: string;
  sep: string;
  header: string;
  sheet: string;
};
export const units = ["Mbps", "Gbps", "Kbps", "bps", "MB/s"] as const;
export type NetworkMap = {
  time: number;
  rx: number;
  tx: number;
  rxUnit: string;
  txUnit: string;
};
export type Preview = {
  network?: {
    mapping: NetworkMap;
    units: string[];
    blocked: number[];
    detected: boolean;
    ambiguous: ("rx" | "tx" | "time")[];
  };
  cols: string[];
  rows: string[][];
  quality: Quality;
  settings: Settings & { sheets: string[]; short: number };
};
// Older servers reject unknown options, including an explicit network: null.
export function importOptions(
  settings: Partial<Settings>,
  preview: Preview | null,
  selected?: NetworkMap | null,
) {
  return preview?.network
    ? { ...settings, network: selected ?? null }
    : settings;
}
export type Spec = {
  method: string;
  engine: string;
  x: number;
  y: number;
  mu: number;
  limit: number;
  target: number;
  unit: string;
  time: number;
};
export type Result = {
  id: number;
  created?: string;
  revision: number;
  result: {
    traffic?: import("./TrafficReview").Traffic;
    engine: string;
    version: string;
    library: string;
    spec: Spec;
    variables: string[];
    points: [string | number, number][];
    counts: [string, number][];
    metrics: Record<string, number | null>;
    issues: string[];
    n: number;
    excluded: number;
  };
};
export type Workspace = Project & {
  localAI?: boolean;
  monthly?: boolean;
  koreanModel?: boolean;
  trafficPatterns?: boolean;
  network?: NetworkMap | null;
  types: Record<string, string | null>;
  cols: string[];
  rows: [number, string[]][];
  quality: Quality;
  total: number;
  page: number;
  canRedo: boolean;
  parent: number;
  steps: {
    id: number;
    parent: number;
    op: { kind: string; file?: string; col?: number };
  }[];
  history: Result[];
};
export type Query = { page: number; q: string; sort: number; desc: boolean };
export const clean: Query = { page: 0, q: "", sort: -1, desc: false };
// Seconds to wait. Each stays above what the server allows itself: 20 s per
// engine run (a review makes up to 18, a line file up to 12 months × 2) and
// 60 s for the local model.
function patience(path: string, body: unknown) {
  if (path.endsWith("/diagnose")) return 400;
  if (path === "lines/import")
    return body instanceof FormData && body.has("options") ? 500 : 120;
  if (path.endsWith("/explain") || path === "smart/brief") return 80;
  if (path.endsWith("/import")) return 120;
  if (path.endsWith("/run") || path.includes("/export?")) return 60;
  // The first look after a start reads the whole local model file once.
  if (/^projects\/\d+\?/.test(path) || path === "smart/model") return 90;
  return 30;
}
// Decoration stops while the server works, so it takes no CPU from the engines.
let open = 0;
function waiting(change: number) {
  open += change;
  globalThis.document?.documentElement.toggleAttribute("data-waiting", open > 0);
}
export async function api(
  path: string,
  body?: unknown,
  method?: string,
): Promise<any> {
  waiting(1);
  try {
    const res = await fetch("/api/" + path, {
      method: method ?? (body ? "POST" : "GET"),
      headers: {
        "X-Studio": "1",
        ...(body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(patience(path, body) * 1000),
    });
    if (!res.ok) {
      const reply = await res.json().catch((e) => {
        if (e instanceof SyntaxError) return {};
        throw e;
      });
      throw new Error(reply.error || "server");
    }
    return await (path.includes("/export?") ? res.blob() : res.json());
  } catch (e) {
    // Neither case says whether the work was done, so nothing is sent again.
    if ((e as Error).name === "TimeoutError") {
      const job = (body as { job?: string } | undefined)?.job;
      if (job) void api("cancel/" + job, {}).catch(() => {});
      throw new Error("slow");
    }
    if (e instanceof TypeError) throw new Error("offline");
    if (e instanceof SyntaxError) throw new Error("server");
    throw e;
  } finally {
    waiting(-1);
  }
}
export function save(blob: Blob, name: string) {
  const el = document.createElement("a");
  el.href = URL.createObjectURL(blob);
  el.download = name;
  el.click();
  setTimeout(() => URL.revokeObjectURL(el.href), 10000);
}
export function num(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) > 0 && Math.abs(n) < 0.0001) return n.toExponential(3);
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}
// A rounded percentage must not conceal which side of the target it is on.
export function formatUsage(value: number, target: number) {
  if (value === target) return String(target);
  const label = num(value);
  if (label !== num(target)) return label;
  return (value < target ? "<" : ">") + target;
}
export const kinds = (t: T): Record<string, string> => ({
  number: t("숫자", "Number"),
  date: t("날짜", "Date"),
  category: t("범주", "Category"),
  text: t("문자", "Text"),
});
export const ops = (t: T): Record<string, string> => ({
  calculate: t("계산 열 추가", "Calculated column"),
  type: t("열 유형 지정", "Set type"),
  append: t("행 이어 붙이기", "Append"),
  replace: t("값 바꾸기", "Replace"),
  edit: t("셀 편집", "Edit cell"),
  paste: t("붙여넣기", "Paste"),
  addRow: t("행 추가", "Add row"),
  dropRow: t("행 삭제", "Delete row"),
  rename: t("열 이름 변경", "Rename column"),
  addCol: t("열 추가", "Add column"),
  dropCol: t("열 삭제", "Delete column"),
  dedup: t("중복 행 제거", "Remove duplicate rows"),
  remove: t("빈 셀이 있는 행 제거", "Drop missing rows"),
  mean: t("평균으로 채우기", "Fill with mean"),
  median: t("중앙값으로 채우기", "Fill with median"),
  mode: t("최빈값으로 채우기", "Fill with mode"),
  scale: t("표준화", "Standardize"),
  normalize: t("0~1 정규화", "Min-max scale"),
  log: t("자연로그 변환", "Natural logarithm"),
});
export const methods = (t: T): Record<string, string> => ({
  summary: t("전체 특징 파악 · 기술통계", "Explore a variable · Summary"),
  capacity: t("회선 용량 점검 · 트래픽", "Plan bandwidth · Traffic"),
  correlation: t(
    "두 변수의 관계 · 피어슨 상관",
    "Measure association · Pearson",
  ),
  regression: t("변화량 추정 · 단순 선형회귀", "Estimate a trend · Regression"),
  onesample: t(
    "기준값과 비교 · 일표본 t 검정",
    "Compare to a target · One-sample t",
  ),
  paired: t("전후 비교 · 대응표본 t 검정", "Compare paired values · Paired t"),
  welch: t("두 집단 비교 · Welch t 검정", "Compare two groups · Welch t"),
  anova: t("여러 집단 비교 · 일원분산분석", "Compare groups · One-way ANOVA"),
});
export const errors = (t: T): Record<string, string> => ({
  zero: t("0으로 나눌 수 없습니다.", "Cannot divide by zero."),
  size: t(
    "파일은 6 MiB, 5만 행, 128열, 25만 셀 이내로 준비하세요.",
    "Limit: 6 MiB, 50,000 rows, 128 columns and 250,000 cells.",
  ),
  unsafe: t(
    "외부 연결 또는 지원하지 않는 문서 요소를 발견했습니다.",
    "External links or unsafe document elements detected.",
  ),
  formula: t(
    "수식이 있습니다. Excel에서 값만 붙여넣은 사본을 사용하세요.",
    "Formulas detected. Save a values-only copy.",
  ),
  format: t(
    "CSV, TSV, TXT, XLSX 또는 JSON 파일을 확인하세요.",
    "Check the CSV, TSV, TXT, XLSX or JSON document.",
  ),
  encoding: t("문자 인코딩을 변경하세요.", "Choose another encoding."),
  header: t(
    "열 이름은 비어 있거나 중복될 수 없습니다. 첫 행 설정을 확인하세요.",
    "Empty or duplicate names. Check the header option.",
  ),
  width: t(
    "열 수와 이름 또는 붙여넣을 범위를 확인하세요.",
    "Check column names, widths or paste bounds.",
  ),
  sample: t(
    "유효한 표본이 부족합니다. 더 많은 행을 선택하세요.",
    "Too few valid observations.",
  ),
  groups: t(
    "그룹별로 2건 이상 필요합니다. Welch는 두 그룹, ANOVA는 2~25개입니다.",
    "Use at least two observations per group. Welch needs two groups, ANOVA needs 2–25.",
  ),
  constant: t(
    "관측값의 변동이 없어 계산할 수 없습니다.",
    "Insufficient variation.",
  ),
  network: t(
    "숫자로 된 전송률 열과 단위를 확인하세요.",
    "Check numeric rate columns and units.",
  ),
  networktime: t(
    "모든 행에 올바른 날짜와 시각이 필요합니다. 원자료를 확인하거나 행 순서를 선택하세요.",
    "Check every timestamp or use row order.",
  ),
  networkappend: t(
    "기존 작업표와 열 연결 및 단위가 다릅니다.",
    "Mapping or units differ from the current table.",
  ),
  numeric: t(
    "숫자 열의 잘못된 값을 수정하세요.",
    "Correct invalid numeric values.",
  ),
  positive: t(
    "음수 트래픽 또는 0 이하의 로그 입력은 사용할 수 없습니다.",
    "Traffic must be non-negative. Log inputs must be positive.",
  ),
  columns: t(
    "서로 다른 유효한 열을 선택하세요.",
    "Select distinct valid columns.",
  ),
  stale: t(
    "다른 작업에서 변경됐습니다. 다시 열어주세요.",
    "Project changed. Reopen it.",
  ),
  engine: t(
    "계산에 실패했습니다. 입력과 Rscript·jsonlite 설치를 확인하세요.",
    "Calculation failed. Check inputs and Rscript/jsonlite.",
  ),
  cancelled: t("분석을 취소했습니다.", "Analysis cancelled."),
  busy: t("다른 분석이 진행 중입니다.", "Another analysis is running."),
  timeout: t("20초 제한을 초과했습니다.", "20 second deadline exceeded."),
  slow: t(
    "응답이 없어 기다리기를 멈췄습니다. 작업이 끝났을 수도 있으니 다시 열어 확인한 뒤 시도하세요.",
    "No answer, so waiting has stopped. The work may still have finished. Reopen and check before trying again.",
  ),
  offline: t(
    "PDAS 서버에 연결하지 못했습니다. 실행 창이 켜져 있는지 확인하고, 다시 열어 저장된 내용을 본 뒤 이어서 하세요.",
    "Could not reach the PDAS server. Check that it is running, then reopen and check what was saved.",
  ),
  piockey: t(
    "연결 키가 맞지 않습니다. PIOC의 설정 → 연결 → PDAS에서 만든 키를 그대로 붙여 넣으세요.",
    "The key does not match. Paste the key made in PIOC under Settings → Links → PDAS.",
  ),
  piocdown: t(
    "PIOC에 연결하지 못했습니다. PIOC가 켜져 있는지, 포트가 맞는지 확인하세요.",
    "Could not reach PIOC. Check that it is running and that the port is right.",
  ),
  piocport: t(
    "이 포트의 응답을 PIOC로 확인하지 못했습니다. 포트 번호를 확인하세요.",
    "The answer on this port is not from PIOC. Check the port number.",
  ),
  piocoff: t(
    "PIOC가 연결되지 않았습니다. 프로젝트 화면의 ‘PIOC 연결’에서 연결하세요.",
    "PIOC is not connected. Use PIOC link on the Projects page.",
  ),
  pioccode: t(
    "보고서 요청이 만료되었습니다. PIOC에서 다시 누르세요.",
    "This report request has expired. Start it again in PIOC.",
  ),
  piocformat: t(
    "PIOC가 보낸 자료를 읽지 못했습니다. 두 제품을 최신판으로 맞춘 뒤 다시 시도하세요.",
    "Could not read the data from PIOC. Update both products and try again.",
  ),
  piocfile: t(
    "연결 설정 파일을 읽지 못했습니다. 다시 연결하세요.",
    "The link settings could not be read. Connect again.",
  ),
  session: t("실행기로 열어 연결하세요.", "Open via the launcher to connect."),
  empty: t("값을 포함한 표가 필요합니다.", "The dataset is empty."),
  server: t(
    "작업을 완료하지 못했습니다. 서버와 입력을 확인하세요.",
    "Check the local server and your input.",
  ),
});
