import type { Result } from "./lib";

export const initialAssumptions = {
  growth: "",
  months: "12",
  backup: "",
  degraded: "",
};
export type Assumptions = typeof initialAssumptions;

function optional(value: string) {
  return value === ""
    ? null
    : /^\d+(\.\d+)?$/.test(value)
      ? Number(value)
      : NaN;
}

// Limit round-off at exact target and whole-Mbps boundaries.
function atLeast(x: number, y: number) {
  return x >= y || y - x <= 8 * Number.EPSILON * Math.max(x, y);
}

function reaches(p95: number, threshold: number, growth: number | null) {
  if (atLeast(p95, threshold)) return 0;
  if (growth == null || !growth || !p95) return null;
  // Find the first whole month, including exact anniversaries.
  for (let month = 1; month <= 120; month++) {
    if (atLeast(p95 * (1 + growth / 100) ** (month / 12), threshold))
      return month;
  }
  return Infinity;
}

export function capacityPlan(
  p95: number,
  peak: number,
  limit: number,
  target: number,
  growth: number | null,
  months: number,
) {
  const ratio = target / 100;
  const threshold = (limit * target) / 100;
  const projected =
    growth == null ? null : p95 * (1 + growth / 100) ** (months / 12);
  const targetMonth = reaches(p95, threshold, growth);
  const fullMonth = reaches(p95, limit, growth);
  const need = (projected ?? p95) / ratio;
  const minimum = Math.max(need, peak);
  if (
    !Number.isFinite(minimum) ||
    !Number.isFinite(threshold) ||
    threshold <= 0
  )
    return null;
  const recommended = atLeast(Math.floor(minimum), minimum)
    ? Math.floor(minimum)
    : Math.ceil(minimum);
  return {
    p95,
    // Keep the displayed and exported percentage aligned at the exact target.
    use:
      targetMonth === 0 && atLeast(threshold, p95)
        ? target
        : (100 * p95) / limit,
    peakAtTarget: atLeast(peak, threshold),
    threshold,
    projected,
    targetMonth,
    fullMonth,
    need,
    recommended,
    growth,
    months,
    limit,
    target,
  };
}

export function monthOffset(stamp: string | undefined, offset: number) {
  const parts = stamp?.match(/^(\d{4})-(\d{2})(?:-|$)/);
  if (!parts || !Number.isFinite(offset)) return null;
  const index = Number(parts[1]) * 12 + Number(parts[2]) - 1 + offset;
  return (
    Math.floor(index / 12) + "-" + String((index % 12) + 1).padStart(2, "0")
  );
}

export function reviewCapacity(a: Result["result"], input: Assumptions) {
  const { limit, target } = a.spec;
  const ratio = target / 100;
  const growth = optional(input.growth);
  const months = Number(input.months);
  const backup = optional(input.backup);
  const degraded = optional(input.degraded);
  if (
    (growth != null && !(growth >= 0 && growth <= 100)) ||
    !/^\d+$/.test(input.months) ||
    !(months >= 1 && months <= 120) ||
    [backup, degraded].some((x) => x != null && !(x >= 0 && x <= 1e12))
  )
    return null;
  const rows = a.traffic?.directions.length
    ? a.traffic.directions
    : [
        {
          key: "selected" as const,
          n: a.n,
          excluded: a.excluded,
          metrics: a.metrics,
          hourly: [],
        },
      ];
  const streams = rows.map((d) => ({
    key: d.key,
    n: d.n,
    excluded: d.excluded,
    p95: d.metrics.p95!,
    peak: d.metrics.peak!,
    above: d.metrics.aboveTarget,
    hours: d.hourly.filter((h) => h.aboveDays >= 2).map((h) => h.hour),
  }));
  const p95 = Math.max(...streams.map((d) => d.p95));
  const peak = Math.max(...streams.map((d) => d.peak));
  if (
    ![p95, peak, ratio, limit].every(Number.isFinite) ||
    ratio <= 0 ||
    limit <= 0
  )
    return null;
  const plan = capacityPlan(p95, peak, limit, target, growth, months);
  if (!plan) return null;
  const { targetMonth } = plan;
  const quality = {
    small: streams.some((d) => d.n < 10),
    gaps:
      streams.some((d) => d.excluded > 0) ||
      a.issues.includes("invalidNumbers"),
    spacing:
      a.issues.includes("spacing") ||
      ["irregular", "invalidTime"].includes(a.traffic?.timeStatus ?? ""),
    peer: a.issues.includes("peerInvalid"),
    mismatch: peak > limit,
  };
  const limited = Object.values(quality).some(Boolean);
  const repeated = streams.some((d) => d.hours.length > 0);
  const status: "verify" | "upgrade" | "plan" | "peaks" | "hold" = limited
    ? "verify"
    : targetMonth === 0
      ? "upgrade"
      : targetMonth != null && targetMonth <= months
        ? "plan"
        : plan.peakAtTarget
          ? "peaks"
          : "hold";
  const scenarios = [limit, backup, degraded, 0].map((capacity) => ({
    capacity,
    safe: capacity == null ? null : capacity * ratio,
    spare: capacity == null ? null : capacity - p95,
    peakSpare: capacity == null ? null : capacity - peak,
  }));
  return {
    ...plan,
    streams,
    peak,
    quality,
    limited,
    repeated,
    status,
    scenarios,
  };
}
export type Assessment = NonNullable<ReturnType<typeof reviewCapacity>>;
