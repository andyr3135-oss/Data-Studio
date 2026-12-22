import type { T } from "./lib";
import { capacityPlan } from "./capacityReview.ts";
export type Rate = {
  p95: number;
  peak: number;
  above: number;
  n: number;
  excluded: number;
  peakAt?: string;
  unit?: string;
  repeatedHours?: number[];
};
export type Month = {
  month: string;
  start: string;
  end: string;
  regular: boolean;
  fullMonth?: boolean;
  version?: string;
  step: number;
  rx?: Rate;
  tx?: Rate;
};
export type LinkData = { name: string; limit: number; months: Month[] };

export function compareMonths(links: LinkData[], target: number) {
  return links
    .flatMap((link) => {
      const byMonth = new Map(link.months.map((m) => [m.month, m]));
      if (byMonth.size !== link.months.length)
        throw new Error("duplicateMonth");
      return link.months.map((m) => {
        const [year, month] = m.month.split("-").map(Number);
        const prev = byMonth.get(
          month === 1
            ? year - 1 + "-12"
            : year + "-" + String(month - 1).padStart(2, "0"),
        );
        const rates = [m.rx, m.tx].filter((x): x is Rate => !!x);
        const p95 = Math.max(...rates.map((x) => x.p95));
        const peak = Math.max(...rates.map((x) => x.peak));
        const plan = capacityPlan(p95, peak, link.limit, target, null, 12);
        if (!plan) throw new Error("settings");
        const atTarget = plan.targetMonth === 0;
        function delta(k: "rx" | "tx") {
          const base = prev?.[k]?.p95;
          const now = m[k]?.p95;
          return base && now != null ? ((now - base) * 100) / base : null;
        }
        const check =
          !m.regular ||
          peak > link.limit ||
          rates.some((x) => x.excluded || x.n < 10);
        const different =
          !!prev &&
          (m.step !== prev.step ||
            !prev.regular ||
            !m.regular ||
            !!m.rx !== !!prev.rx ||
            !!m.tx !== !!prev.tx);
        const decision: "check" | "upgrade" | "peaks" | "hold" = check
          ? "check"
          : atTarget
            ? "upgrade"
            : plan.peakAtTarget
              ? "peaks"
              : "hold";
        return {
          ...m,
          name: link.name,
          limit: link.limit,
          p95,
          peak,
          use: plan.use,
          atTarget,
          required: plan.recommended,
          rxChange: delta("rx"),
          txChange: delta("tx"),
          decision,
          check,
          different,
        };
      });
    })
    .sort((a, b) => b.month.localeCompare(a.month) || b.use - a.use);
}
export function comparisonCSV(rows: (string | number | null | undefined)[][]) {
  return (
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map((v) => {
            const value =
              typeof v === "string" && /^\s*[=+@-]/.test(v)
                ? "'" + v
                : String(v ?? "");
            return '"' + value.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n")
  );
}

export type Comparison = ReturnType<typeof compareMonths>[number];

export function decisionLabel(t: T, row: Comparison) {
  return {
    check: t("자료 확인", "Check data"),
    upgrade: t("증설 검토", "Review upgrade"),
    peaks: t("피크 점검", "Check peaks"),
    hold: t("목표 이내", "Within target"),
  }[row.decision];
}

// Rows are already sorted newest first. Exclude questionable readings
// from capacity decisions and retain a separate count for follow-up.
export function periodSummary(rows: Comparison[], names: string[]) {
  const count = new Set(rows.map((x) => x.month)).size;
  return names.map((name) => {
    const observations = rows.filter((x) => x.name === name);
    const valid = observations.filter((x) => !x.check);
    const highest = valid.reduce<Comparison | undefined>(
      (best, x) => (!best || x.use > best.use ? x : best),
      undefined,
    );
    return {
      name,
      count,
      observed: observations.length,
      check: observations.length - valid.length,
      partial: observations.filter((x) => !x.fullMonth).length,
      upgrades: valid.filter((x) => x.decision === "upgrade").length,
      peaks: valid.filter((x) => x.decision === "peaks").length,
      highest,
    };
  });
}
