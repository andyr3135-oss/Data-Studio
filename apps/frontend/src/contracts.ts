// LG U+ OfficeNet standalone monthly charges per IP, VAT included.
// https://www.lguplus.com/biz/all/telecom/internet-cctv/officenet/B000000005
// Checked 2026-12-15. The columns are 36, 24, 12 months, then no commitment.
export const terms = [36, 24, 12, 0] as const;
export type Term = (typeof terms)[number];
const prices = {
  100: {
    dynamic: [30800, 33000, 35200, 37400],
    fixed: [41800, 45100, 48400, 51700],
  },
  500: {
    dynamic: [44000, 46200, 50600, 56100],
    fixed: [49500, 51700, 56100, 61600],
  },
  1000: {
    dynamic: [49500, 53900, 58300, 62700],
    fixed: [60500, 66000, 71500, 77000],
  },
};
export const examples = {
  branch: { from: 100, to: 500, fixed: false },
  office: { from: 500, to: 1000, fixed: false },
  static: { from: 500, to: 1000, fixed: true },
} as const;
export type Example = keyof typeof examples;

export function preset(key: Example, term: Term) {
  const { from, to, fixed } = examples[key];
  const index = terms.indexOf(term);
  function fee(speed: keyof typeof prices) {
    const rates = prices[speed];
    return rates.dynamic[index] + (fixed ? rates.fixed[index] : 0);
  }
  return {
    from: String(from),
    to: String(to),
    monthly: String(fee(from)),
    next: String(fee(to)),
    once: "0",
  };
}
export type Quote = ReturnType<typeof preset>;
const valid = (s: string, min: number) =>
  /^\d+$/.test(s) && Number(s) >= min && Number(s) <= 1_000_000_000;

export function compare(q: Quote, term: Term, p95?: number) {
  if (!valid(q.from, 1)) return null;
  const candidate = compareCandidate(q, term, p95);
  if (!candidate) return null;
  return {
    currentUse: p95 == null ? null : (100 * p95) / Number(q.from),
    ...candidate,
  };
}

export function compareCandidate(
  q: Omit<Quote, "from">,
  term: Term,
  p95?: number,
) {
  if (
    !valid(q.to, 1) ||
    ![q.monthly, q.next, q.once].every((v) => !v || valid(v, 0))
  )
    return null;
  const usage = (speed: string) =>
    p95 == null ? null : (100 * p95) / Number(speed);
  const delta = q.monthly && q.next ? Number(q.next) - Number(q.monthly) : null;
  const extra = (months: number) =>
    delta == null || !q.once ? null : delta * months + Number(q.once);
  return {
    candidateUse: usage(q.to),
    delta,
    year: extra(12),
    term: term ? extra(term) : null,
  };
}

// Competing offers must apply to the same circuit and evaluation period.
export type Vendor = {
  name: string;
  to: string;
  next: string;
  once: string;
  lead: string;
};
export type Budget = {
  monthly: string;
  benefit: string;
  term: Term;
  vendors: Vendor[];
  demo: boolean;
};

export function emptyBudget(): Budget {
  return {
    monthly: "",
    benefit: "",
    term: 0,
    demo: false,
    vendors: ["KT", "SK브로드밴드", "LG U+"].map((name) => ({
      name,
      to: "",
      next: "",
      once: "",
      lead: "",
    })),
  };
}

export function exampleBudget(): Budget {
  // Deliberately anonymous. These amounts are not published carrier prices.
  return {
    monthly: "55000",
    benefit: "60000",
    term: 24,
    demo: true,
    vendors: [
      { name: "A", to: "2000", next: "89000", once: "110000", lead: "1" },
      { name: "B", to: "2000", next: "82000", once: "240000", lead: "2" },
      { name: "C", to: "1000", next: "66000", once: "90000", lead: "1" },
    ],
  };
}

export type Demand = {
  limit: number;
  recommended: number;
  targetMonth: number | null;
  limited: boolean;
};
const active = (v: Vendor) => !!(v.to || v.next || v.once || v.lead);

export function validBudget(b: Budget) {
  const quotes = b.vendors.filter(active);
  const names = quotes.map((v) => v.name.trim().toLowerCase());
  return (
    terms.includes(b.term) &&
    [b.monthly, b.benefit].every((v) => !v || valid(v, 0)) &&
    names.every(Boolean) &&
    new Set(names).size === names.length &&
    quotes.every(
      (v) =>
        valid(v.to, 1) &&
        valid(v.next, 0) &&
        (!v.once || valid(v.once, 0)) &&
        (!v.lead || (valid(v.lead, 0) && Number(v.lead) <= 120)),
    )
  );
}

export function compareBudget(b: Budget, demand: Demand) {
  if (!validBudget(b)) return null;
  const months = b.term || 12;
  const baseline = b.monthly ? Number(b.monthly) * months : null;
  const benefit = b.benefit ? Number(b.benefit) : null;
  const quotes = b.vendors.filter(active).map((v) => {
    const { delta, year, term } = compareCandidate(
      { ...v, monthly: b.monthly },
      b.term,
    )!;
    const extra = b.term ? term : year;
    const total = v.once ? Number(v.next) * months + Number(v.once) : null;
    const issue =
      demand.limited || !demand.recommended
        ? "verify"
        : Number(v.to) < demand.recommended
          ? "short"
          : Number(v.to) <= demand.limit
            ? "notUpgrade"
            : total == null
              ? "incomplete"
              : null;
    const net =
      issue || extra == null || benefit == null
        ? null
        : benefit * months - extra;
    const monthlyGain =
      benefit == null || delta == null ? null : benefit - delta;
    const payback =
      net == null || monthlyGain == null || monthlyGain <= 0
        ? null
        : Math.ceil(Number(v.once) / monthlyGain);
    const breakEven =
      issue || extra == null ? null : Math.max(0, Math.ceil(extra / months));
    const orderMonth =
      issue ||
      !v.lead ||
      demand.targetMonth == null ||
      !Number.isFinite(demand.targetMonth)
        ? null
        : Math.max(0, demand.targetMonth - Number(v.lead));
    return {
      ...v,
      name: v.name.trim(),
      total,
      delta,
      extra,
      year,
      net,
      payback,
      breakEven,
      orderMonth,
      issue,
    };
  });
  const qualified = quotes
    .filter((q) => !q.issue)
    .sort(
      (a, b) =>
        a.total! - b.total! ||
        Number(a.lead || Infinity) - Number(b.lead || Infinity),
    );
  const best = qualified[0];
  const gap = qualified.length > 1 ? qualified[1].total! - best.total! : null;
  // If a lower price implies a longer wait, show the least expensive
  // faster alternative. Do not infer the financial impact of waiting.
  const faster = best?.lead
    ? qualified.find((q) => q.lead && Number(q.lead) < Number(best.lead))
    : undefined;
  const expedite = faster && {
    name: faster.name,
    months: Number(best.lead) - Number(faster.lead),
    premium: faster.total! - best.total!,
  };
  return { quotes, months, baseline, benefit, best, gap, qualified, expedite };
}
