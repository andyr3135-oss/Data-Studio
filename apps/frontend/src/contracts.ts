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
export function compare(q: Quote, term: Term, p95?: number) {
  const valid = (s: string, min: number) =>
    /^\d+$/.test(s) && Number(s) >= min && Number(s) <= 1_000_000_000;
  if (
    !valid(q.from, 1) ||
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
    currentUse: usage(q.from),
    candidateUse: usage(q.to),
    delta,
    year: extra(12),
    term: term ? extra(term) : null,
  };
}
