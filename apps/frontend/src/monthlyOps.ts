import type { T } from "./lib";

export type Period = {
  received: number; solved: number; left: number; timed: number; ontime: number | null; hours: number | null;
  rated: number; rating: number | null; reopened: number; auto: number; visited: number;
};
export type Action = { code: string; name?: string; n: number; rate?: number; before?: number; of?: number; left?: number };
export type Monthly = {
  month: string; asof: string; partial: boolean; days: [string, string, string, string]; goal: number; min: number;
  example: boolean; edited: boolean; version: number; late: number;
  current: Period; previous: Period; actions: Action[];
  trend: { month: string; received: number; solved: number; ontime: number | null }[];
  categories: (Period & { name: string; before: number })[]; priorities: (Period & { name: string; before: number })[];
};

const NAMES: Record<string, string> = {
  "네트워크·VPN": "Network · VPN", "계정·권한": "Accounts · access", "PC·장비": "PCs · devices", "소프트웨어·라이선스": "Software · licences",
  "빌드·개발 환경": "Build · dev tools", "테스트 단말·개발 키트": "Test devices · kits", "보안 의심": "Security",
};
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

export const nameText = (name: string, t: T) => t(name, NAMES[name] ?? name);
export const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)}%`);
export function monthText(month: string, t: T, short = false) {
  const [y, m] = month.split("-").map(Number);
  return short ? t(`${m}월`, MONTHS[m - 1]) : t(`${y}년 ${m}월`, `${MONTHS[m - 1]} ${y}`);
}
export function dayText(day: string, t: T) {
  const [, m, d] = day.split("-").map(Number);
  return t(`${m}월 ${d}일`, `${MONTHS[m - 1]} ${d}`);
}

/** How a value moved. `good` says which direction is better: 1 up, -1 down, 0 neither. */
export function change(now: number | null, before: number | null, kind: "count" | "rate" | "plain", good: 1 | -1 | 0) {
  if (now == null || before == null) return { text: "–", tone: "" };
  const d = kind === "rate" ? Math.round(now * 100) - Math.round(before * 100) : Math.round((now - before) * 100) / 100;
  if (!d) return { text: "0", tone: "" };
  return { text: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}${kind === "rate" ? "%p" : ""}`, tone: !good ? "" : d * good > 0 ? "good" : "bad" };
}

export function headline(r: Monthly, t: T) {
  const c = r.current;
  if (!c.received && !c.solved) return t(`이 기간에 들어오거나 해결한 요청이 없습니다. 남은 요청은 ${c.left}건입니다.`, `No tickets came in or were solved. ${c.left} are still open.`);
  const first = t(`요청 ${c.received}건이 들어왔고 ${c.solved}건을 해결했습니다. 남은 요청은 ${c.left}건입니다.`, `${c.received} tickets came in and ${c.solved} were solved. ${c.left} are still open.`);
  if (c.ontime == null || c.timed < r.min) return first;
  const ok = c.ontime >= r.goal;
  return `${first} ${t(
    `해결한 요청의 ${pct(c.ontime)}를 목표 시간 안에 끝내 기준 ${pct(r.goal)}${ok ? "를 지켰습니다" : "에 못 미쳤습니다"}.`,
    `${pct(c.ontime)} were solved on time, ${ok ? "meeting" : "below"} the ${pct(r.goal)} mark.`,
  )}`;
}

/** [task, evidence] */
export function actionText(a: Action, r: Monthly, t: T): [string, string] {
  const name = a.name ? nameText(a.name, t) : "";
  switch (a.code) {
    case "late": return [t("목표 시간을 넘긴 요청부터 처리", "Clear the overdue tickets first"),
      t(`${r.asof} 기준 ${a.n}건이 목표 시간을 넘긴 채 처리 중`, `${a.n} open tickets are past their target as of ${r.asof}`)];
    case "slow": return [t(`${name} 분야의 담당 인원과 목표 시간 점검`, `Review staffing and targets for ${name}`),
      t(`해결 ${a.n}건 중 ${pct(a.rate!)}만 목표 시간 안에 완료`, `Only ${pct(a.rate!)} of ${a.n} solved on time`)];
    case "backlog": return [t("쌓이는 요청을 줄이도록 인원 배치 조정", "Adjust staffing to bring the backlog down"),
      t(`남은 요청이 ${a.before}건에서 ${a.n}건으로 증가`, `Open tickets went from ${a.before} to ${a.n}`)];
    case "rising": return [t(`${name} 요청이 늘어난 원인 확인`, `Find out why ${name} tickets rose`),
      t(`접수가 ${a.before}건에서 ${a.n}건으로 증가`, `Received went from ${a.before} to ${a.n}`)];
    case "server": return [t("반복된 서버 장애의 원인을 PLAC에서 확인", "Check the causes of server failures in PLAC"),
      t(`PLAC가 찾은 서버 장애 ${a.n}건`, `${a.n} server failures found by PLAC`)];
    case "reopened": return [t("다시 열린 요청의 해결 방법 점검", "Review how reopened tickets were solved"),
      t(`해결 ${a.of}건 중 ${a.n}건이 다시 열린 적 있음`, `${a.n} of ${a.of} solved tickets had been reopened`)];
    case "rating": return [t("만족도가 낮은 이유 확인", "Find out why ratings are low"),
      t(`응답 ${a.n}건의 평균 ${a.rate}점`, `Average ${a.rate} from ${a.n} answers`)];
    default: return [t(`${name} 해결 가이드 보강`, `Improve the ${name} guides`),
      t(`접수 ${a.of}건 중 ${a.n}건이 이 분야`, `${a.n} of ${a.of} tickets were in this category`)];
  }
}
