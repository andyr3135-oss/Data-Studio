export type Rate = {
  p95: number;
  peak: number;
  above: number;
  n: number;
  excluded: number;
};
export type Month = {
  month: string;
  start: string;
  end: string;
  regular: boolean;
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
        const use = (100 * p95) / link.limit;
        const required = Math.ceil(Math.max(peak, (p95 * 100) / target));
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
        return {
          ...m,
          name: link.name,
          limit: link.limit,
          p95,
          peak,
          use,
          required,
          rxChange: delta("rx"),
          txChange: delta("tx"),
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
